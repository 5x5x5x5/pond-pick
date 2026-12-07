// Single-threaded SQLite Durable Object hosting one choosing bowl with Hibernatable WebSockets + HTTP API parity.
import { DurableObject } from 'cloudflare:workers';
import {
  b64u,
  bind,
  cancelClaim,
  catchItem,
  claimByToken,
  confirmClaim,
  createBowl,
  editClaim,
  hostOp,
  hostView,
  join,
  lunge,
  markCompleted,
  phrase,
  playerOf,
  playerView,
  reclaim,
  safeEqual,
  spit,
  spitAll,
  tick,
  type Bowl,
  type BowlConfig,
  type BowlEvent,
  type BowlItemInput,
  type HostOp,
  type LungeEvent,
  type Out,
} from '@pond-pick/core';
import { checkClaimFields, checkItemInput, isHexColor, num, opt, str } from './validate';
import type { PondEnv } from './worker';

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const bad = (error: string) => json({ error }, 400);

const RATE_MS = 250;
const SAVE_EVERY_MS = 5000;
const MAX_RECLAIM_FAILS = 5;
const RECLAIM_WINDOW_MS = 60_000;

type Role = 'player' | 'host' | 'claim';
type Body = Record<string, unknown>;

interface SocketMeta {
  authed: boolean;
  role?: 'player' | 'host';
  device?: string;
  viaPersonalLink?: boolean;
}

export class BowlDO extends DurableObject<PondEnv> {
  private bowl: Bowl | null = null;
  private lastSaved = 0;
  private lunges: LungeEvent[] = [];
  private lastAttempt = new Map<string, number>();
  /** Per-device reclaim rate limit (prevents one player's typos from throttling others). */
  private failedReclaims = new Map<string, number[]>();

  constructor(ctx: DurableObjectState, env: PondEnv) {
    super(ctx, env);
    this.sql('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)');
    this.sql('CREATE TABLE IF NOT EXISTS events (time INTEGER, actor TEXT, action TEXT, itemId TEXT, detail TEXT)');
    const row = this.sql("SELECT v FROM kv WHERE k = 'bowl'").toArray()[0];
    if (row) this.bowl = JSON.parse(row.v as string) as Bowl;
  }

  private sql(q: string, ...args: (string | number | null)[]) {
    return this.ctx.storage.sql.exec(q, ...args);
  }

  private uniquePhrase(b: Bowl): string {
    const used = new Set(b.players.map((p) => p.code));
    for (let i = 0; i < 8; i++) {
      const c = phrase();
      if (!used.has(c)) return c;
    }
    return phrase();
  }

  private commit(b: Bowl, events: BowlEvent[]) {
    this.sql("INSERT OR REPLACE INTO kv (k, v) VALUES ('bowl', ?)", JSON.stringify(b));
    this.bowl = b;
    this.lastSaved = Date.now();
    for (const e of events) {
      this.sql('INSERT INTO events VALUES (?, ?, ?, ?, ?)', e.time, e.actor, e.action, e.itemId ?? null, e.detail ?? null);
    }
  }

  private recentEvents(): BowlEvent[] {
    return this.sql('SELECT * FROM events ORDER BY rowid DESC LIMIT 200')
      .toArray()
      .map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null)) as unknown as BowlEvent);
  }

  private setExpireAlarm(b: Bowl) {
    const grace = Math.max(1, b.config.rules.autoExpireDays) * 86_400_000;
    return this.ctx.storage.setAlarm(Date.now() + grace);
  }

  async init(id: string, tokens: Bowl['tokens'], config: BowlConfig, items: BowlItemInput[]) {
    if (this.bowl) throw new Error('bowl already exists');
    const { bowl, events } = createBowl(config, items, { id, tokens }, Date.now());
    this.commit(bowl, events);
    await this.setExpireAlarm(bowl);
  }

  private async wipe() {
    this.bowl = null;
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.close(1001, 'Bowl deleted'); } catch {}
    }
    await this.ctx.storage.deleteAll();
    this.sql('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)');
    this.sql('CREATE TABLE IF NOT EXISTS events (time INTEGER, actor TEXT, action TEXT, itemId TEXT, detail TEXT)');
  }

  async alarm() {
    await this.wipe();
  }

  private resolveAuth(b: Bowl, secret: string): { role: Role | null; personalPlayerId?: string } {
    const isPlayer = safeEqual(secret, b.tokens.player);
    const isHost = safeEqual(secret, b.tokens.host);
    const personal = b.players.filter((p) => safeEqual(secret, p.secret))[0];
    const isClaim = b.claims.filter((c) => safeEqual(secret, c.token)).length > 0;
    if (isHost) return { role: 'host' };
    if (isPlayer) return { role: 'player' };
    if (personal) return { role: 'player', personalPlayerId: personal.id };
    if (isClaim) return { role: 'claim' };
    return { role: null };
  }

  /** Push fresh per-viewer state to every authenticated Hibernatable WebSocket client. */
  private broadcast() {
    const b = this.bowl;
    if (!b) return;
    const sockets = this.ctx.getWebSockets();
    if (!sockets.length) return;
    const now = Date.now();
    let cachedEvents: BowlEvent[] | null = null;
    for (const ws of sockets) {
      const meta = ws.deserializeAttachment() as SocketMeta | null;
      if (!meta?.authed) continue;
      try {
        if (meta.role === 'host') {
          cachedEvents ??= this.recentEvents();
          ws.send(JSON.stringify({ type: 'state', state: hostView(b, now, cachedEvents) }));
        } else {
          ws.send(JSON.stringify({
            type: 'state',
            state: playerView(b, now, meta.device, this.lunges, Boolean(meta.viaPersonalLink)),
          }));
        }
      } catch {
        try { ws.close(1011, 'Send failed'); } catch {}
      }
    }
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 4096) return;
    let msg: { type?: string; token?: string; device?: string };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong' }));
      return;
    }
    if (msg.type !== 'auth' || !this.bowl || typeof msg.token !== 'string') return;

    const dot = msg.token.indexOf('.');
    const secret = dot >= 0 ? msg.token.slice(dot + 1) : '';
    const auth = this.resolveAuth(this.bowl, secret);
    if (auth.role !== 'player' && auth.role !== 'host') {
      ws.close(4401, 'Unauthorized');
      return;
    }
    const now = Date.now();
    const t = tick(this.bowl, now);
    if (t.events.length) this.commit(t.bowl, t.events);
    let b = this.bowl!;
    const device = str(msg.device, 100, 8) ? msg.device : undefined;
    if (auth.personalPlayerId && device) {
      const bound = bind(b, now, device, auth.personalPlayerId);
      if (bound.events.length) {
        this.commit(bound.bowl, bound.events);
        b = this.bowl!;
      }
    }
    const meta: SocketMeta = {
      authed: true,
      role: auth.role,
      device,
      viaPersonalLink: Boolean(auth.personalPlayerId),
    };
    ws.serializeAttachment(meta);
    const state = auth.role === 'host'
      ? hostView(b, now, this.recentEvents())
      : playerView(b, now, device, this.lunges, Boolean(auth.personalPlayerId));
    ws.send(JSON.stringify({ type: 'authed', state }));
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try { ws.close(code, reason); } catch {}
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);

    // Hibernatable WebSocket upgrade (auth happens in first message so secrets never hit URL logs)
    if (url.pathname === '/api/ws' && req.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      if (!this.bowl) return json({ error: 'not found' }, 404);
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ authed: false } satisfies SocketMeta);
      return new Response(null, { status: 101, webSocket: client });
    }

    let body: Body = {};
    if (req.method === 'POST') {
      const text = await req.text();
      try {
        body = text.length < 100_000 ? JSON.parse(text) : (null as never);
      } catch {
        body = null as never;
      }
      if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        return bad('body must be a JSON object');
      }
    }

    // Zero `await` from here to response (except final delete wipe): single-threaded race-free turn!
    const b0 = this.bowl;
    if (!b0) return json({ error: 'unauthorized' }, 401);
    const authHeader = req.headers.get('authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const secret = token.slice(token.indexOf('.') + 1);
    const auth = this.resolveAuth(b0, secret);
    if (!auth.role) return json({ error: 'unauthorized' }, 401);

    const now = Date.now();
    const ticked = tick(b0, now);
    if (ticked.events.length) {
      this.commit(ticked.bowl, ticked.events);
      this.broadcast();
    }
    let b = this.bowl!;
    const device = req.headers.get('x-device') ?? '';
    if (auth.personalPlayerId && str(device, 100, 8)) {
      const bound = bind(b, now, device, auth.personalPlayerId);
      if (bound.events.length) {
        this.commit(bound.bowl, bound.events);
        b = this.bowl!;
      }
    }

    const route = `${req.method} ${url.pathname}`;
    const needRole = (r: Role) => (auth.role === r ? null : json({ error: 'forbidden' }, 403));
    const needDevice = () => (str(device, 100, 8) ? null : bad('X-Device header required'));

    if (route === 'GET /api/state') {
      if (auth.role === 'claim') return json({ error: 'forbidden' }, 403);
      if (auth.role === 'host') return json(hostView(b, now, this.recentEvents()));
      const me = playerOf(b, device);
      if (me) {
        me.lastSeen = now;
        if (now - this.lastSaved >= SAVE_EVERY_MS) this.commit(b, []);
      }
      return json(playerView(b, now, device, this.lunges, Boolean(auth.personalPlayerId)));
    }

    if (route === 'GET /api/claim') {
      if (auth.role !== 'claim') return json({ error: 'forbidden' }, 403);
      const card = claimByToken(b, secret);
      return card ? json(card) : json({ error: 'not found' }, 404);
    }

    const respond = <T>(out: Out<T>, forceBroadcast = false) => {
      if (out.events.length) {
        this.commit(out.bowl, out.events);
        this.broadcast();
      } else if (forceBroadcast) {
        this.broadcast();
      }
      return json(out.result);
    };

    switch (route) {
      case 'POST /api/join': {
        const e = needRole('player') ?? needDevice();
        if (e) return e;
        const { name, color, goal, contact } = body;
        if (
          !str(name, 40, 1)
          || !name.trim()
          || !isHexColor(color)
          || !opt(goal, (g) => Number.isInteger(g) && (g as number) >= 1 && (g as number) <= 50)
          || !opt(contact, (c) => str(c, 100))
        ) return bad('invalid join');
        return respond(
          join(b, now, device, {
            name: name.trim(),
            color,
            goal: goal as number | undefined,
            contact: contact as string | undefined,
          }, b64u(12), this.uniquePhrase(b)),
        );
      }
      case 'POST /api/reclaim': {
        const e = needRole('player') ?? needDevice();
        if (e) return e;
        if (!str(body.code, 60, 1)) return bad('invalid code');
        const tries = (this.failedReclaims.get(device) ?? []).filter((ts) => now - ts < RECLAIM_WINDOW_MS);
        if (tries.length >= MAX_RECLAIM_FAILS) {
          this.failedReclaims.set(device, tries);
          return json({ ok: false, reason: 'rate', message: 'Too many tries — wait a minute and try again.' });
        }
        const out = reclaim(b, now, device, body.code);
        if (!out.result.ok) {
          tries.push(now);
          this.failedReclaims.set(device, tries);
          if (this.failedReclaims.size > 500) {
            for (const [d, arr] of this.failedReclaims) {
              if (!arr.some((ts) => now - ts < RECLAIM_WINDOW_MS)) this.failedReclaims.delete(d);
            }
          }
        }
        return respond(out);
      }
      case 'POST /api/bind': {
        const e = needRole('claim') ?? needDevice();
        if (e) return e;
        const c = b.claims.find((x) => safeEqual(secret, x.token) && x.status !== 'cancelled');
        return c ? respond(bind(b, now, device, c.playerId)) : json({ error: 'not found' }, 404);
      }
      case 'POST /api/catch':
      case 'POST /api/lunge': {
        const e = needRole('player') ?? needDevice();
        if (e) return e;
        const isCatch = route.endsWith('catch');
        if (!opt(body.angle, num) || (!isCatch && !num(body.angle))) return bad('invalid angle');
        if (isCatch && !str(body.itemId, 40, 1)) return bad('invalid itemId');
        const last = this.lastAttempt.get(device) ?? 0;
        this.lastAttempt.set(device, now);
        if (this.lastAttempt.size > 1000) {
          for (const [d, at] of this.lastAttempt) if (now - at > 10_000) this.lastAttempt.delete(d);
        }
        if (now - last < RATE_MS) return json({ ok: false, reason: 'rate', message: 'Slow down a little.' }, 429);
        const out = isCatch ? catchItem(b, now, device, body.itemId as string) : lunge(b, now, device);
        const me = playerOf(b, device);
        if (me) {
          this.lunges = this.lunges.filter((l) => now - l.time < 5000).slice(-50);
          this.lunges.push({
            playerId: me.id,
            angle: (body.angle as number | undefined) ?? 0,
            time: now,
            caught: isCatch && out.result.ok,
          });
        }
        return respond(out, Boolean(me));
      }
      case 'POST /api/spit':
      case 'POST /api/cancel':
      case 'POST /api/complete': {
        const e = needRole('player') ?? needDevice();
        if (e) return e;
        if (!str(body.itemId, 40, 1)) return bad('invalid itemId');
        const fn = route.endsWith('spit') ? spit : route.endsWith('cancel') ? cancelClaim : markCompleted;
        return respond(fn(b, now, device, body.itemId));
      }
      case 'POST /api/spit-all': {
        const e = needRole('player') ?? needDevice();
        if (e) return e;
        return respond(spitAll(b, now, device));
      }
      case 'POST /api/claim':
      case 'POST /api/edit-claim': {
        const e = needRole('player') ?? needDevice();
        if (e) return e;
        if (!str(body.itemId, 40, 1)) return bad('invalid itemId');
        const fields = body.fields ?? {};
        if (!checkClaimFields(fields)) return bad('invalid fields');
        return respond(
          route.endsWith('edit-claim')
            ? editClaim(b, now, device, { itemId: body.itemId, fields })
            : confirmClaim(b, now, device, { itemId: body.itemId, fields }, b64u(12)),
        );
      }
      case 'POST /api/host': {
        const e = needRole('host');
        if (e) return e;
        if (body.op === 'delete') return this.wipe().then(() => json({ ok: true }));
        const catIds = new Set(b.config.categories.map((c) => c.id));
        const op = body.op;
        const ok =
          (op === 'add-item' && checkItemInput(body.item, catIds) === null)
          || (['remove-item', 'toggle-urgent', 'cancel-claim', 'mark-completed', 'reopen-claim'].includes(String(op)) && str(body.itemId, 40, 1))
          || (op === 'update-config' && body.config && typeof body.config === 'object' && !Array.isArray(body.config));
        if (!ok) return bad('invalid host op');
        const out = hostOp(b, now, body as unknown as HostOp);
        const res = respond(out);
        if (op === 'update-config' && this.bowl) await this.setExpireAlarm(this.bowl);
        return res;
      }
    }
    return json({ error: 'not found' }, 404);
  }
}
