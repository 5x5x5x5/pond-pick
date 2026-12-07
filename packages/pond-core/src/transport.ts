// Transport-agnostic client interface + Local (with BroadcastChannel & Pass-and-Play) and Remote (WebSocket + adaptive HTTP polling) adapters.
import {
  cancelClaim,
  catchItem,
  confirmClaim,
  createBowl,
  editClaim,
  hostOp,
  join,
  lunge,
  markCompleted,
  playerOf,
  reclaim,
  spit,
  spitAll,
  tick,
} from './engine';
import { b64u, phrase } from './secrets';
import type {
  Bowl,
  BowlConfig,
  BowlEvent,
  BowlItemInput,
  ClaimFieldValues,
  ClaimView,
  HostOp,
  HostView,
  LungeEvent,
  Out,
  PlayerView,
  Result,
  RuleHooks,
} from './types';
import { hostView, playerView } from './views';

export interface PondTransport {
  readonly mode: 'local' | 'remote';
  readonly role: 'player' | 'host';
  getState(): Promise<PlayerView | HostView>;
  subscribe(onView: (view: PlayerView | HostView) => void, onError?: (err: unknown) => void): () => void;
  refresh(): Promise<void>;
  join(req: { name: string; color: string; goal?: number; contact?: string }): Promise<Result>;
  reclaim(code: string): Promise<Result>;
  catchItem(itemId: string, angle?: number): Promise<Result<{ heldUntil: number }>>;
  lunge(angle: number): Promise<Result>;
  spit(itemId: string): Promise<Result>;
  spitAll(): Promise<Result>;
  confirmClaim(itemId: string, fields: ClaimFieldValues): Promise<Result<{ claim: ClaimView }>>;
  editClaim(itemId: string, fields: ClaimFieldValues): Promise<Result<{ claim: ClaimView }>>;
  markCompleted(itemId: string): Promise<Result>;
  cancelClaim(itemId: string): Promise<Result>;
  hostOp(op: HostOp): Promise<Result>;
  destroy(): void;
}

export interface LocalTransport extends PondTransport {
  readonly mode: 'local';
  readonly bowlId: string;
  getDevice(): string;
  setDevice(deviceId: string): void;
  listLocalPlayers(): { id: string; name: string; color: string; device: string }[];
  switchToNewPlayer(): string;
  getRawBowl(): Bowl;
  resetBowl(config: BowlConfig, items: BowlItemInput[]): void;
}

interface LocalEnvelope {
  bowl: Bowl;
  events: BowlEvent[];
}

interface BrowserGlobals {
  localStorage?: { getItem(k: string): string | null; setItem(k: string, v: string): void };
  BroadcastChannel?: new (name: string) => {
    postMessage(msg: unknown): void;
    close(): void;
    onmessage: ((ev: { data: unknown }) => void) | null;
  };
  document?: {
    hidden: boolean;
    addEventListener(type: string, fn: () => void): void;
    removeEventListener(type: string, fn: () => void): void;
  };
  location?: { origin: string };
}

const g = globalThis as unknown as BrowserGlobals;

const STORAGE_PREFIX = 'pond-pick:local:';

function readStored(key: string): LocalEnvelope | null {
  try {
    const raw = g.localStorage?.getItem(key);
    return raw ? (JSON.parse(raw) as LocalEnvelope) : null;
  } catch {
    return null;
  }
}

function writeStored(key: string, data: LocalEnvelope): void {
  try {
    g.localStorage?.setItem(key, JSON.stringify(data));
  } catch {
    /* ignore storage quota errors */
  }
}

export interface LocalTransportOptions {
  bowlId: string;
  role?: 'player' | 'host';
  initialConfig?: BowlConfig;
  initialItems?: BowlItemInput[];
  deviceId?: string;
  persist?: boolean;
  hooks?: RuleHooks;
}

/**
 * Zero-backend transport running @pond-pick/core right in the browser.
 * Persists to localStorage, syncs live across multiple browser tabs via BroadcastChannel,
 * and supports single-device Pass-and-Play via setDevice() / switchToNewPlayer().
 */
export function createLocalTransport(options: LocalTransportOptions): LocalTransport {
  const role = options.role ?? 'player';
  const persist = options.persist ?? true;
  const storageKey = `${STORAGE_PREFIX}${options.bowlId}`;

  let device = options.deviceId ?? `dev-${b64u(8)}`;
  let lunges: LungeEvent[] = [];
  let envelope: LocalEnvelope;

  const existing = persist ? readStored(storageKey) : null;
  if (existing) {
    envelope = existing;
  } else if (options.initialConfig && options.initialItems) {
    const created = createBowl(
      options.initialConfig,
      options.initialItems,
      { id: options.bowlId, tokens: { player: 'local-player', host: 'local-host' } },
      Date.now(),
    );
    envelope = { bowl: created.bowl, events: created.events };
    if (persist) writeStored(storageKey, envelope);
  } else {
    throw new Error(`Local bowl "${options.bowlId}" not found and no initial config provided.`);
  }

  const listeners = new Set<(v: PlayerView | HostView) => void>();
  const channel = g.BroadcastChannel ? new g.BroadcastChannel(`pond-pick:${options.bowlId}`) : null;

  const currentView = (): PlayerView | HostView => {
    const now = Date.now();
    const t = tick(envelope.bowl, now);
    if (t.events.length) {
      envelope = { bowl: t.bowl, events: [...t.events, ...envelope.events].slice(0, 200) };
      if (persist) writeStored(storageKey, envelope);
    }
    const me = playerOf(envelope.bowl, device);
    if (me && role === 'player') me.lastSeen = now;
    return role === 'host'
      ? hostView(envelope.bowl, now, envelope.events)
      : playerView(envelope.bowl, now, device, lunges, false);
  };

  const emit = () => {
    const v = currentView();
    for (const fn of listeners) fn(v);
  };

  const commit = <T>(out: Out<T>, broadcastLunge?: LungeEvent): Result<T> => {
    if (out.events.length) {
      envelope = { bowl: out.bowl, events: [...out.events, ...envelope.events].slice(0, 200) };
      if (persist) writeStored(storageKey, envelope);
    }
    if (broadcastLunge) {
      lunges = [...lunges.filter((l) => Date.now() - l.time < 5000).slice(-30), broadcastLunge];
    }
    channel?.postMessage({ type: 'sync', envelope, lunge: broadcastLunge });
    emit();
    return out.result;
  };

  if (channel) {
    channel.onmessage = (ev: { data: unknown }) => {
      const msg = ev.data as { type?: string; envelope?: LocalEnvelope; lunge?: LungeEvent };
      if (msg?.type !== 'sync') return;
      if (msg.envelope) envelope = msg.envelope;
      if (msg.lunge) {
        lunges = [...lunges.filter((l) => Date.now() - l.time < 5000).slice(-30), msg.lunge];
      }
      emit();
    };
  }

  let timer: ReturnType<typeof setInterval> | null = null;
  const ensureTimer = () => {
    if (timer || listeners.size === 0) return;
    timer = setInterval(() => {
      const now = Date.now();
      const hasExpiring = envelope.bowl.items.some((m) => m.state === 'held' && (m.heldUntil ?? 0) <= now);
      if (hasExpiring) emit();
    }, 1000);
  };

  return {
    mode: 'local',
    role,
    bowlId: options.bowlId,
    getDevice: () => device,
    setDevice(d: string) {
      device = d;
      emit();
    },
    listLocalPlayers() {
      return envelope.bowl.players.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        device: p.devices[0] ?? '',
      }));
    },
    switchToNewPlayer() {
      device = `dev-${b64u(8)}`;
      emit();
      return device;
    },
    getRawBowl: () => envelope.bowl,
    resetBowl(config, items) {
      const created = createBowl(config, items, { id: options.bowlId, tokens: envelope.bowl.tokens }, Date.now());
      envelope = { bowl: created.bowl, events: created.events };
      lunges = [];
      if (persist) writeStored(storageKey, envelope);
      channel?.postMessage({ type: 'sync', envelope });
      emit();
    },
    async getState() {
      return currentView();
    },
    subscribe(onView) {
      listeners.add(onView);
      ensureTimer();
      onView(currentView());
      return () => {
        listeners.delete(onView);
        if (listeners.size === 0 && timer) {
          clearInterval(timer);
          timer = null;
        }
      };
    },
    async refresh() {
      if (persist) {
        const latest = readStored(storageKey);
        if (latest) envelope = latest;
      }
      emit();
    },
    async join(req) {
      return commit(join(envelope.bowl, Date.now(), device, req, b64u(12), phrase()));
    },
    async reclaim(code) {
      return commit(reclaim(envelope.bowl, Date.now(), device, code));
    },
    async catchItem(itemId, angle = 0) {
      const now = Date.now();
      const out = catchItem(envelope.bowl, now, device, itemId, options.hooks);
      const me = playerOf(out.bowl, device);
      return commit(out, me ? { playerId: me.id, angle, time: now, caught: out.result.ok } : undefined);
    },
    async lunge(angle) {
      const now = Date.now();
      const out = lunge(envelope.bowl, now, device);
      const me = playerOf(envelope.bowl, device);
      return commit(out, me ? { playerId: me.id, angle, time: now, caught: false } : undefined);
    },
    async spit(itemId) {
      return commit(spit(envelope.bowl, Date.now(), device, itemId));
    },
    async spitAll() {
      return commit(spitAll(envelope.bowl, Date.now(), device));
    },
    async confirmClaim(itemId, fields) {
      return commit(confirmClaim(envelope.bowl, Date.now(), device, { itemId, fields }, b64u(12), options.hooks));
    },
    async editClaim(itemId, fields) {
      return commit(editClaim(envelope.bowl, Date.now(), device, { itemId, fields }, options.hooks));
    },
    async markCompleted(itemId) {
      return commit(markCompleted(envelope.bowl, Date.now(), device, itemId));
    },
    async cancelClaim(itemId) {
      return commit(cancelClaim(envelope.bowl, Date.now(), device, itemId));
    },
    async hostOp(op) {
      return commit(hostOp(envelope.bowl, Date.now(), op));
    },
    destroy() {
      if (timer) clearInterval(timer);
      timer = null;
      listeners.clear();
      channel?.close();
    },
  };
}

// ---------- Remote Transport (WebSocket push + Adaptive HTTP Polling fallback) ----------

export class ApiError extends Error {
  constructor(public readonly status: number, message?: string) {
    super(message ?? `HTTP ${status}`);
  }
}

export interface RemoteTransportOptions {
  /** Secret bearer token formatted as `<bowlId>.<secret>`. */
  token: string;
  role?: 'player' | 'host';
  deviceId: string;
  /** Base origin (defaults to current page origin `''`). */
  baseUrl?: string;
  /** Attempt WebSocket push on `/api/ws` before falling back to adaptive HTTP polling (default: true). */
  useWebSocket?: boolean;
}

export function createRemoteTransport(options: RemoteTransportOptions): PondTransport {
  const base = (options.baseUrl ?? '').replace(/\/$/, '');
  const role = options.role ?? 'player';
  const useWs = options.useWebSocket ?? true;

  const request = async <T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${options.token}`,
        'X-Device': options.deviceId,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new ApiError(res.status);
    return res.json() as Promise<T>;
  };

  let lastView: PlayerView | HostView | null = null;
  let ws: WebSocket | null = null;
  let wsConnected = false;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const listeners = new Set<(v: PlayerView | HostView) => void>();
  const errorListeners = new Set<(e: unknown) => void>();

  const dispatch = (v: PlayerView | HostView) => {
    lastView = v;
    for (const fn of listeners) fn(v);
  };

  const pollIntervalMs = () => {
    if (wsConnected) return 10_000; // lightweight heartbeat while WS is healthy
    if (lastView?.role === 'player' && (lastView.players.some((p) => p.online) || lastView.heldByOthers > 0)) {
      return 1000;
    }
    return 3000;
  };

  const fetchNow = async () => {
    if (stopped) return;
    try {
      const v = await request<PlayerView | HostView>('GET', '/api/state');
      dispatch(v);
    } catch (err) {
      for (const fn of errorListeners) fn(err);
      if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
        stopped = true;
        if (pollTimer) clearTimeout(pollTimer);
        ws?.close();
      }
    }
  };

  const schedulePoll = () => {
    if (pollTimer) clearTimeout(pollTimer);
    if (stopped || g.document?.hidden) return;
    pollTimer = setTimeout(async () => {
      await fetchNow();
      schedulePoll();
    }, pollIntervalMs());
  };

  const connectWs = () => {
    if (!useWs || stopped || typeof WebSocket === 'undefined') return;
    try {
      const origin = base || g.location?.origin || '';
      if (!origin) return;
      const wsUrl = origin.replace(/^http/, 'ws') + `/api/ws?bowl=${encodeURIComponent(options.token.split('.')[0])}`;
      const sock = new WebSocket(wsUrl);
      ws = sock;
      sock.addEventListener('open', () => {
        // Send token & device over the encrypted socket body (never in URL logs)
        sock.send(JSON.stringify({ type: 'auth', token: options.token, device: options.deviceId }));
      });
      sock.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type?: string; state?: PlayerView | HostView };
          if (msg.type === 'authed') {
            wsConnected = true;
            if (msg.state) dispatch(msg.state);
            schedulePoll();
          } else if (msg.type === 'state' && msg.state) {
            dispatch(msg.state);
          } else if (msg.type === 'refresh') {
            void fetchNow();
          }
        } catch {
          /* ignore malformed frames */
        }
      });
      sock.addEventListener('close', () => {
        wsConnected = false;
        if (ws === sock) ws = null;
        if (!stopped) {
          schedulePoll();
          reconnectTimer = setTimeout(connectWs, 4000);
        }
      });
      sock.addEventListener('error', () => {
        wsConnected = false;
      });
    } catch {
      wsConnected = false;
    }
  };

  const onVis = () => {
    if (!g.document) return;
    if (g.document.hidden) {
      if (pollTimer) clearTimeout(pollTimer);
    } else {
      void fetchNow().then(schedulePoll);
    }
  };

  const mutate = async <T>(path: string, body: unknown): Promise<Result<T>> => {
    const r = await request<Result<T>>('POST', path, body);
    if (!wsConnected) void fetchNow();
    return r;
  };

  return {
    mode: 'remote',
    role,
    async getState() {
      return request<PlayerView | HostView>('GET', '/api/state');
    },
    subscribe(onView, onError) {
      const wasEmpty = listeners.size === 0;
      listeners.add(onView);
      if (onError) errorListeners.add(onError);
      if (lastView) onView(lastView);
      if (wasEmpty) {
        stopped = false;
        g.document?.addEventListener('visibilitychange', onVis);
        void fetchNow().then(schedulePoll);
        connectWs();
      }
      return () => {
        listeners.delete(onView);
        if (onError) errorListeners.delete(onError);
        if (listeners.size === 0) {
          stopped = true;
          if (pollTimer) clearTimeout(pollTimer);
          if (reconnectTimer) clearTimeout(reconnectTimer);
          g.document?.removeEventListener('visibilitychange', onVis);
          ws?.close();
          ws = null;
        }
      };
    },
    refresh: fetchNow,
    join: (req) => mutate('/api/join', req),
    reclaim: (code) => mutate('/api/reclaim', { code }),
    catchItem: (itemId, angle = 0) => mutate<{ heldUntil: number }>('/api/catch', { itemId, angle }),
    lunge: (angle) => mutate('/api/lunge', { angle }),
    spit: (itemId) => mutate('/api/spit', { itemId }),
    spitAll: () => mutate('/api/spit-all', {}),
    confirmClaim: (itemId, fields) => mutate<{ claim: ClaimView }>('/api/claim', { itemId, fields }),
    editClaim: (itemId, fields) => mutate<{ claim: ClaimView }>('/api/edit-claim', { itemId, fields }),
    markCompleted: (itemId) => mutate('/api/complete', { itemId }),
    cancelClaim: (itemId) => mutate('/api/cancel', { itemId }),
    hostOp: (op) => mutate('/api/host', op),
    destroy() {
      stopped = true;
      if (pollTimer) clearTimeout(pollTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      g.document?.removeEventListener('visibilitychange', onVis);
      ws?.close();
      ws = null;
      listeners.clear();
      errorListeners.clear();
    },
  };
}
