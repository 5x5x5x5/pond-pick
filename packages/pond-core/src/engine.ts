// Pure, immutable Hold-then-Confirm choosing engine. Zero DOM, zero Cloudflare, zero Three.js.
import { normalizeCode, safeEqual } from './secrets';
import {
  DEFAULT_RULES,
  type Bowl,
  type BowlConfig,
  type BowlEvent,
  type BowlItem,
  type BowlItemInput,
  type Claim,
  type ClaimFieldDef,
  type ClaimFieldValues,
  type ClaimView,
  type HostOp,
  type Out,
  type Player,
  type Refusal,
  type RuleHooks,
} from './types';
import { claimView } from './views';

const NOT_JOINED = 'Join the bowl first.';

function ev(time: number, actor: string, action: string, itemId?: string, detail?: string): BowlEvent {
  return { time, actor, action, ...(itemId ? { itemId } : {}), ...(detail ? { detail } : {}) };
}

function done<T = Record<string, never>>(bowl: Bowl, events: BowlEvent[], extra?: T): Out<T> {
  return { bowl, events, result: { ok: true, ...(extra ?? ({} as T)) } };
}

function refuse<T = Record<string, never>>(bowl: Bowl, reason: Refusal, message: string, fieldId?: string): Out<T> {
  return { bowl, events: [], result: { ok: false, reason, message, ...(fieldId ? { fieldId } : {}) } };
}

export function playerOf(bowl: Bowl, device: string | undefined): Player | undefined {
  if (!device) return undefined;
  return bowl.players.find((p) => p.devices.includes(device));
}

function makeItem(input: BowlItemInput, seq: number, fallbackCategoryId: string): BowlItem {
  return {
    id: input.id?.trim() || `m${seq}`,
    label: input.label.trim(),
    categoryId: input.categoryId || fallbackCategoryId,
    ...(input.icon ? { icon: input.icon } : {}),
    ...(input.color ? { color: input.color } : {}),
    ...(input.finish ? { finish: input.finish } : {}),
    ...(input.tag?.trim() ? { tag: input.tag.trim() } : {}),
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    size: input.size ?? 'normal',
    urgent: Boolean(input.urgent),
    ...(input.claimFields ? { claimFields: input.claimFields } : {}),
    ...(input.meta ? { meta: input.meta } : {}),
    state: 'pool',
  };
}

export function createBowl(
  config: BowlConfig,
  items: BowlItemInput[],
  meta: { id: string; tokens: Bowl['tokens'] },
  now: number,
): { bowl: Bowl; events: BowlEvent[] } {
  const mergedConfig: BowlConfig = {
    ...config,
    rules: { ...DEFAULT_RULES, ...config.rules },
  };
  const fallbackCat = mergedConfig.categories[0]?.id ?? 'default';
  let seq = 0;
  const built = items.map((item) => makeItem(item, seq++, fallbackCat));
  const bowl: Bowl = {
    id: meta.id,
    createdAt: now,
    config: mergedConfig,
    tokens: meta.tokens,
    items: built,
    players: [],
    claims: [],
    nextItemSeq: seq,
  };
  return { bowl, events: [ev(now, 'system', 'created', undefined, `${built.length} items`)] };
}

/** Clock-driven transitions: expire lapsed holds so marbles return cleanly to the bowl. */
export function tick(bowl: Bowl, now: number): { bowl: Bowl; events: BowlEvent[] } {
  const expiring = bowl.items.filter((m) => m.state === 'held' && (m.heldUntil ?? 0) <= now);
  if (!expiring.length) return { bowl, events: [] };
  const b = structuredClone(bowl);
  const events: BowlEvent[] = [];
  for (const m of b.items) {
    if (m.state === 'held' && (m.heldUntil ?? 0) <= now) {
      events.push(ev(now, 'system', 'hold-expired', m.id, m.heldBy));
      m.state = 'pool';
      delete m.heldBy;
      delete m.heldUntil;
    }
  }
  return { bowl: b, events };
}

export function join(
  bowl: Bowl,
  now: number,
  device: string,
  req: { name: string; color: string; goal?: number; contact?: string },
  secret: string,
  code: string,
): Out {
  const name = req.name.trim();
  if (!name) return refuse(bowl, 'missing-detail', 'Enter your name.');
  const b = structuredClone(bowl);
  let p = playerOf(b, device);
  if (p) {
    p.name = name;
    p.color = req.color;
    p.goal = req.goal;
    p.contact = req.contact?.trim() || undefined;
    p.lastSeen = now;
  } else {
    p = {
      id: `p${b.players.length}`,
      name,
      color: req.color,
      ...(req.goal !== undefined ? { goal: req.goal } : {}),
      ...(req.contact?.trim() ? { contact: req.contact.trim() } : {}),
      devices: [device],
      secret,
      code,
      lastSeen: now,
    };
    b.players.push(p);
  }
  return done(b, [ev(now, p.id, 'join', undefined, p.name)]);
}

/** Bind a device to an existing player (via personal link, claim card, or 3-word phrase). */
export function bind(bowl: Bowl, now: number, device: string, playerId: string): Out {
  const target = bowl.players.find((p) => p.id === playerId);
  if (!target) return refuse(bowl, 'gone', 'That player is not in this bowl.');
  if (target.devices.includes(device)) return done(bowl, []);
  const b = structuredClone(bowl);
  for (const p of b.players) {
    p.devices = p.devices.filter((d) => d !== device);
  }
  const mine = b.players.find((p) => p.id === playerId)!;
  mine.devices.push(device);
  mine.lastSeen = now;
  return done(b, [ev(now, mine.id, 'bind')]);
}

/** Reclaim an existing player identity on a new device using their 3-word come-back phrase. */
export function reclaim(bowl: Bowl, now: number, device: string, rawCode: string): Out {
  const norm = normalizeCode(rawCode);
  if (!norm) return refuse(bowl, 'missing-detail', 'Enter your 3-word come-back phrase.');
  let hitId: string | null = null;
  for (const p of bowl.players) {
    if (!p.code) continue;
    if (safeEqual(norm, normalizeCode(p.code))) hitId = p.id;
  }
  if (!hitId) return refuse(bowl, 'gone', 'We did not recognize that phrase. Double-check the spelling or ask the host for your link.');
  return bind(bowl, now, device, hitId);
}

export function lunge(bowl: Bowl, _now: number, device: string): Out {
  return playerOf(bowl, device) ? done(bowl, []) : refuse(bowl, 'not-joined', NOT_JOINED);
}

/** Reserve a marble in the player's tray for `rules.holdSeconds`. */
export function catchItem(
  bowl: Bowl,
  now: number,
  device: string,
  itemId: string,
  hooks?: RuleHooks,
): Out<{ heldUntil: number }> {
  const player = playerOf(bowl, device);
  if (!player) return refuse(bowl, 'not-joined', NOT_JOINED);
  const item = bowl.items.find((x) => x.id === itemId);
  if (!item) return refuse(bowl, 'gone', 'That marble is not in the bowl.');
  if (item.state === 'held' || item.state === 'claimed' || item.state === 'completed') {
    const ownerId = item.state === 'held'
      ? item.heldBy
      : bowl.claims.find((c) => c.itemId === item.id && c.status !== 'cancelled')?.playerId;
    const winner = bowl.players.find((p) => p.id === ownerId)?.name;
    return refuse(bowl, 'taken', winner ? `${winner} beat you to that one!` : 'Someone else got it first.');
  }
  if (item.state !== 'pool') return refuse(bowl, 'gone', 'That marble is no longer available.');

  const heldCount = bowl.items.filter((x) => x.state === 'held' && x.heldBy === player.id).length;
  if (heldCount >= bowl.config.rules.maxHeldPerPlayer) {
    return refuse(
      bowl,
      'tray-full',
      `Your tray is full (${bowl.config.rules.maxHeldPerPlayer} max). Confirm or spit one back first.`,
    );
  }

  const hookRefusal = hooks?.canCatch?.(bowl, player, item, now);
  if (hookRefusal) return refuse(bowl, hookRefusal.reason, hookRefusal.message);

  const b = structuredClone(bowl);
  const target = b.items.find((x) => x.id === itemId)!;
  const heldUntil = now + bowl.config.rules.holdSeconds * 1000;
  target.state = 'held';
  target.heldBy = player.id;
  target.heldUntil = heldUntil;
  const me = b.players.find((p) => p.id === player.id)!;
  me.lastSeen = now;
  return done(b, [ev(now, player.id, 'catch', item.id)], { heldUntil });
}

/** Return a single held marble back to the bowl. */
export function spit(bowl: Bowl, now: number, device: string, itemId: string): Out {
  const player = playerOf(bowl, device);
  if (!player) return refuse(bowl, 'not-joined', NOT_JOINED);
  const item = bowl.items.find((x) => x.id === itemId);
  if (!item || item.state !== 'held') return refuse(bowl, 'gone', 'That marble is not currently held.');
  if (item.heldBy !== player.id) return refuse(bowl, 'not-yours', 'That marble is held by someone else.');
  const b = structuredClone(bowl);
  const target = b.items.find((x) => x.id === itemId)!;
  target.state = 'pool';
  delete target.heldBy;
  delete target.heldUntil;
  return done(b, [ev(now, player.id, 'spit', item.id)]);
}

/** Return every marble this player is currently holding. */
export function spitAll(bowl: Bowl, now: number, device: string): Out {
  const player = playerOf(bowl, device);
  if (!player) return refuse(bowl, 'not-joined', NOT_JOINED);
  const held = bowl.items.filter((x) => x.state === 'held' && x.heldBy === player.id);
  if (!held.length) return done(bowl, []);
  const b = structuredClone(bowl);
  const events: BowlEvent[] = [];
  for (const m of b.items) {
    if (m.state === 'held' && m.heldBy === player.id) {
      m.state = 'pool';
      delete m.heldBy;
      delete m.heldUntil;
      events.push(ev(now, player.id, 'spit', m.id));
    }
  }
  return done(b, events);
}

function validateFields(
  defs: ClaimFieldDef[],
  raw: ClaimFieldValues,
): { ok: true; clean: ClaimFieldValues } | { ok: false; fieldId: string; message: string } {
  const clean: ClaimFieldValues = {};
  for (const def of defs) {
    const val = raw[def.id];
    if (def.type === 'checkbox') {
      const checked = Boolean(val);
      if (def.required && !checked) {
        return { ok: false, fieldId: def.id, message: `Please check "${def.label}".` };
      }
      clean[def.id] = checked;
    } else {
      const s = typeof val === 'string' ? val.trim() : '';
      if (def.required && !s) {
        return { ok: false, fieldId: def.id, message: `Please fill in "${def.label}".` };
      }
      if (def.type === 'select' && s && def.options?.length && !def.options.includes(s)) {
        return { ok: false, fieldId: def.id, message: `Choose a valid option for "${def.label}".` };
      }
      if (s) clean[def.id] = s;
    }
  }
  return { ok: true, clean };
}

/** Confirm a held marble from the player's tray, turning it into a committed Claim. */
export function confirmClaim(
  bowl: Bowl,
  now: number,
  device: string,
  req: { itemId: string; fields?: ClaimFieldValues },
  claimToken: string,
  hooks?: RuleHooks,
): Out<{ claim: ClaimView }> {
  const player = playerOf(bowl, device);
  if (!player) return refuse(bowl, 'not-joined', NOT_JOINED);
  const item = bowl.items.find((x) => x.id === req.itemId);
  if (!item) return refuse(bowl, 'gone', 'That marble is not in the bowl.');
  if (item.state !== 'held' || item.heldBy !== player.id) {
    return refuse(bowl, 'not-yours', 'Your hold expired or this marble is not in your tray.');
  }

  const maxClaims = bowl.config.rules.maxClaimsPerPlayer;
  if (maxClaims !== null) {
    const activeClaims = bowl.claims.filter((c) => c.playerId === player.id && c.status !== 'cancelled').length;
    if (activeClaims >= maxClaims) {
      return refuse(bowl, 'claim-limit', `Each player can claim up to ${maxClaims} item${maxClaims === 1 ? '' : 's'}.`);
    }
  }

  const defs = item.claimFields ?? bowl.config.claimFields;
  const checked = validateFields(defs, req.fields ?? {});
  if (!checked.ok) return refuse(bowl, 'missing-detail', checked.message, checked.fieldId);

  const hookRefusal = hooks?.canConfirm?.(bowl, player, item, checked.clean, now);
  if (hookRefusal) return refuse(bowl, hookRefusal.reason, hookRefusal.message, hookRefusal.fieldId);

  const b = structuredClone(bowl);
  const target = b.items.find((x) => x.id === item.id)!;
  target.state = 'claimed';
  target.urgent = false;
  delete target.heldBy;
  delete target.heldUntil;

  const claim: Claim = {
    id: `c${b.claims.length}`,
    itemId: item.id,
    playerId: player.id,
    fields: checked.clean,
    status: 'claimed',
    token: claimToken,
    claimedAt: now,
  };
  b.claims.push(claim);
  const summary = Object.values(checked.clean).find((v) => typeof v === 'string' && v.length > 0);
  return done(b, [ev(now, player.id, 'claim', item.id, typeof summary === 'string' ? summary : item.label)], {
    claim: claimView(b, claim),
  });
}

/** Edit fields on an existing active claim. */
export function editClaim(
  bowl: Bowl,
  now: number,
  device: string,
  req: { itemId: string; fields: ClaimFieldValues },
  hooks?: RuleHooks,
): Out<{ claim: ClaimView }> {
  if (!bowl.config.rules.allowEditClaim) {
    return refuse(bowl, 'not-allowed', 'Editing confirmed claims is disabled for this bowl.');
  }
  const player = playerOf(bowl, device);
  if (!player) return refuse(bowl, 'not-joined', NOT_JOINED);
  const claim = bowl.claims.find((c) => c.itemId === req.itemId && c.status === 'claimed');
  const item = bowl.items.find((x) => x.id === req.itemId);
  if (!claim || !item) return refuse(bowl, 'gone', 'There is no active claim to edit.');
  if (claim.playerId !== player.id) return refuse(bowl, 'not-yours', 'That claim belongs to someone else.');

  const defs = item.claimFields ?? bowl.config.claimFields;
  const checked = validateFields(defs, req.fields);
  if (!checked.ok) return refuse(bowl, 'missing-detail', checked.message, checked.fieldId);

  const hookRefusal = hooks?.canConfirm?.(bowl, player, item, checked.clean, now);
  if (hookRefusal) return refuse(bowl, hookRefusal.reason, hookRefusal.message, hookRefusal.fieldId);

  const b = structuredClone(bowl);
  const nextClaim = b.claims.find((c) => c.id === claim.id)!;
  nextClaim.fields = checked.clean;
  return done(b, [ev(now, player.id, 'edit-claim', item.id)], { claim: claimView(b, nextClaim) });
}

/** Mark one of your own claims as completed. */
export function markCompleted(bowl: Bowl, now: number, device: string, itemId: string): Out {
  const player = playerOf(bowl, device);
  if (!player) return refuse(bowl, 'not-joined', NOT_JOINED);
  const claim = bowl.claims.find((c) => c.itemId === itemId && c.status === 'claimed');
  const item = bowl.items.find((x) => x.id === itemId);
  if (!claim || !item) return refuse(bowl, 'gone', 'No active claim found.');
  if (claim.playerId !== player.id) return refuse(bowl, 'not-yours', 'That claim belongs to someone else.');
  const b = structuredClone(bowl);
  const c = b.claims.find((x) => x.id === claim.id)!;
  c.status = 'completed';
  c.completedAt = now;
  b.items.find((x) => x.id === itemId)!.state = 'completed';
  return done(b, [ev(now, player.id, 'completed', itemId)]);
}

/** Cancel a claim, returning the marble to the bowl. */
export function cancelClaim(bowl: Bowl, now: number, device: string, itemId: string): Out {
  if (!bowl.config.rules.allowCancel) {
    return refuse(bowl, 'not-allowed', 'Cancelling confirmed claims is disabled for this bowl.');
  }
  const player = playerOf(bowl, device);
  if (!player) return refuse(bowl, 'not-joined', NOT_JOINED);
  const claim = bowl.claims.find((c) => c.itemId === itemId && c.status === 'claimed');
  if (!claim) return refuse(bowl, 'gone', 'There is no active claim to cancel.');
  if (claim.playerId !== player.id) return refuse(bowl, 'not-yours', 'That claim belongs to someone else.');
  return releaseClaim(bowl, now, player.id, itemId);
}

function releaseClaim(bowl: Bowl, now: number, actor: string, itemId: string): Out {
  const claim = bowl.claims.find((c) => c.itemId === itemId && (c.status === 'claimed' || c.status === 'completed'));
  const item = bowl.items.find((x) => x.id === itemId);
  if (!claim || !item) return refuse(bowl, 'gone', 'There is no claim to cancel.');
  const b = structuredClone(bowl);
  b.claims.find((c) => c.id === claim.id)!.status = 'cancelled';
  const m = b.items.find((x) => x.id === itemId)!;
  m.state = 'pool';
  delete m.heldBy;
  delete m.heldUntil;
  if (b.config.rules.markCancelledUrgent) m.urgent = true;
  return done(b, [ev(now, actor, 'cancel-claim', itemId, m.urgent ? 'urgent' : undefined)]);
}

/** Organizer / host management operations. */
export function hostOp(bowl: Bowl, now: number, op: HostOp): Out {
  const b = structuredClone(bowl);
  switch (op.op) {
    case 'add-item': {
      if (!op.item.label?.trim()) return refuse(bowl, 'missing-detail', 'Give the new marble a label.');
      const fallbackCat = b.config.categories[0]?.id ?? 'default';
      const created = makeItem(op.item, b.nextItemSeq++, fallbackCat);
      b.items.push(created);
      return done(b, [ev(now, 'host', 'add-item', created.id, created.label)]);
    }
    case 'remove-item': {
      const m = b.items.find((x) => x.id === op.itemId);
      if (!m || m.state === 'removed') return refuse(bowl, 'gone', 'That marble is not in the bowl.');
      if (m.state === 'claimed' || m.state === 'completed') {
        return refuse(bowl, 'not-allowed', 'Cancel the claim first before removing this marble.');
      }
      m.state = 'removed';
      delete m.heldBy;
      delete m.heldUntil;
      return done(b, [ev(now, 'host', 'remove-item', m.id, m.label)]);
    }
    case 'toggle-urgent': {
      const m = b.items.find((x) => x.id === op.itemId);
      if (!m || m.state === 'removed') return refuse(bowl, 'gone', 'That marble does not exist.');
      m.urgent = !m.urgent;
      return done(b, [ev(now, 'host', 'toggle-urgent', m.id, m.urgent ? 'on' : 'off')]);
    }
    case 'cancel-claim':
      return releaseClaim(bowl, now, 'host', op.itemId);
    case 'mark-completed': {
      const c = b.claims.find((x) => x.itemId === op.itemId && x.status === 'claimed');
      const m = b.items.find((x) => x.id === op.itemId);
      if (!c || !m) return refuse(bowl, 'gone', 'No active claim found.');
      c.status = 'completed';
      c.completedAt = now;
      m.state = 'completed';
      return done(b, [ev(now, 'host', 'completed', op.itemId)]);
    }
    case 'reopen-claim': {
      const c = b.claims.find((x) => x.itemId === op.itemId && x.status === 'completed');
      const m = b.items.find((x) => x.id === op.itemId);
      if (!c || !m) return refuse(bowl, 'gone', 'No completed claim found.');
      c.status = 'claimed';
      delete c.completedAt;
      m.state = 'claimed';
      return done(b, [ev(now, 'host', 'reopen-claim', op.itemId)]);
    }
    case 'update-config': {
      if (op.config.title !== undefined && op.config.title.trim()) b.config.title = op.config.title.trim();
      if (op.config.subtitle !== undefined) b.config.subtitle = op.config.subtitle.trim() || undefined;
      if (op.config.instructions !== undefined) b.config.instructions = op.config.instructions.trim() || undefined;
      if (op.config.rules) b.config.rules = { ...b.config.rules, ...op.config.rules };
      return done(b, [ev(now, 'host', 'update-config')]);
    }
  }
}
