// Strict projection firewall: filters secrets & contacts by role and resolves category defaults.
import { playerOf } from './engine';
import { safeEqual } from './secrets';
import {
  PATHS,
  type Bowl,
  type BowlEvent,
  type BowlItem,
  type Claim,
  type ClaimCardView,
  type ClaimView,
  type HeldItemView,
  type HostView,
  type ItemView,
  type LungeEvent,
  type PlayerActorView,
  type PlayerView,
} from './types';

const ONLINE_WINDOW_MS = 12_000;

export function itemView(bowl: Bowl, item: BowlItem): ItemView {
  const cat = bowl.config.categories.find((c) => c.id === item.categoryId) ?? bowl.config.categories[0];
  return {
    id: item.id,
    label: item.label,
    categoryId: item.categoryId,
    categoryLabel: cat?.label ?? 'Item',
    icon: item.icon ?? cat?.icon ?? '✨',
    color: item.color ?? cat?.color ?? '#5b8fa3',
    finish: item.finish ?? cat?.finish ?? 'clear',
    ...(item.tag ? { tag: item.tag } : {}),
    ...(item.description ? { description: item.description } : {}),
    size: item.size,
    urgent: item.urgent,
    claimFields: item.claimFields ?? bowl.config.claimFields,
    ...(item.meta ? { meta: item.meta } : {}),
  };
}

export function claimView(bowl: Bowl, claim: Claim): ClaimView {
  const item = bowl.items.find((x) => x.id === claim.itemId)!;
  const player = bowl.players.find((p) => p.id === claim.playerId);
  return {
    id: claim.id,
    item: itemView(bowl, item),
    playerId: claim.playerId,
    playerName: player?.name ?? 'Player',
    fields: claim.fields,
    status: claim.status === 'completed' ? 'completed' : 'claimed',
    token: claim.token,
    claimedAt: claim.claimedAt,
    ...(claim.completedAt ? { completedAt: claim.completedAt } : {}),
  };
}

export function playerView(
  bowl: Bowl,
  now: number,
  device: string | undefined,
  lunges: LungeEvent[] = [],
  viaPersonalLink = false,
): PlayerView {
  const me = playerOf(bowl, device);
  const activeItems = bowl.items.filter((m) => m.state !== 'removed');
  const poolItems = activeItems.filter((m) => m.state === 'pool').map((m) => itemView(bowl, m));
  const heldByOthers = activeItems.filter((m) => m.state === 'held' && m.heldBy !== me?.id).length;
  const claimedTotal = activeItems.filter((m) => m.state === 'claimed' || m.state === 'completed').length;

  const players: PlayerActorView[] = bowl.players
    .filter((p) => p.id !== me?.id)
    .map((p) => {
      const myClaims = bowl.claims
        .filter((c) => c.playerId === p.id && c.status !== 'cancelled')
        .map((c) => {
          const iv = itemView(bowl, bowl.items.find((x) => x.id === c.itemId)!);
          return {
            itemId: iv.id,
            label: iv.label,
            categoryLabel: iv.categoryLabel,
            ...(iv.tag ? { tag: iv.tag } : {}),
            status: (c.status === 'completed' ? 'completed' : 'claimed') as 'claimed' | 'completed',
          };
        });
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        online: now - p.lastSeen <= ONLINE_WINDOW_MS,
        lastSeen: p.lastSeen,
        claimedCount: myClaims.length,
        claims: myClaims,
      };
    });

  const recentLunges = lunges.filter((l) => l.playerId !== me?.id && now - l.time < 5000);

  const meView: PlayerView['me'] = me
    ? {
        id: me.id,
        name: me.name,
        color: me.color,
        ...(me.goal !== undefined ? { goal: me.goal } : {}),
        ...(me.contact ? { contact: me.contact } : {}),
        held: bowl.items
          .filter((m) => m.state === 'held' && m.heldBy === me.id)
          .map((m): HeldItemView => ({ ...itemView(bowl, m), heldUntil: m.heldUntil! })),
        claims: bowl.claims
          .filter((c) => c.playerId === me.id && c.status !== 'cancelled')
          .map((c) => claimView(bowl, c)),
        link: PATHS.player(`${bowl.id}.${me.secret}`),
        code: me.code,
      }
    : null;

  return {
    role: 'player',
    bowlId: bowl.id,
    now,
    config: bowl.config,
    items: poolItems,
    players,
    lunges: recentLunges,
    heldByOthers,
    totalItems: activeItems.length,
    claimedTotal,
    sharedLink: PATHS.player(`${bowl.id}.${bowl.tokens.player}`),
    ...(viaPersonalLink ? { viaPersonalLink: true } : {}),
    me: meView,
  };
}

export function hostView(bowl: Bowl, now: number, events: BowlEvent[] = []): HostView {
  const playerLinks: Record<string, string> = {};
  const safePlayers = bowl.players.map((p) => {
    playerLinks[p.id] = PATHS.player(`${bowl.id}.${p.secret}`);
    const { secret: _s, code: _c, ...rest } = p;
    return rest;
  });

  const stats = {
    pool: bowl.items.filter((m) => m.state === 'pool').length,
    held: bowl.items.filter((m) => m.state === 'held').length,
    claimed: bowl.items.filter((m) => m.state === 'claimed').length,
    completed: bowl.items.filter((m) => m.state === 'completed').length,
    removed: bowl.items.filter((m) => m.state === 'removed').length,
    onlinePlayers: bowl.players.filter((p) => now - p.lastSeen <= ONLINE_WINDOW_MS).length,
  };

  return {
    role: 'host',
    bowlId: bowl.id,
    now,
    bowl: { ...bowl, players: safePlayers },
    links: {
      player: PATHS.player(`${bowl.id}.${bowl.tokens.player}`),
      host: PATHS.host(`${bowl.id}.${bowl.tokens.host}`),
    },
    playerLinks,
    stats,
    events,
  };
}

export function claimByToken(bowl: Bowl, secret: string): ClaimCardView | null {
  const claim = bowl.claims.find((c) => c.status !== 'cancelled' && safeEqual(secret, c.token));
  if (!claim) return null;
  return {
    role: 'claim',
    bowlId: bowl.id,
    bowlTitle: bowl.config.title,
    claim: claimView(bowl, claim),
    sharedLink: PATHS.player(`${bowl.id}.${bowl.tokens.player}`),
  };
}
