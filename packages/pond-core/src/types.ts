// Domain-agnostic contract for the Hold-then-Confirm marble choosing engine.

export const MARBLE_FINISHES = ['clear', 'frosted', 'striped', 'gold', 'woven'] as const;
export type MarbleFinish = (typeof MARBLE_FINISHES)[number];

export const FINISH_LABELS: Record<MarbleFinish, string> = {
  clear: 'Clear glass',
  frosted: 'Frosted glass',
  striped: 'Striped band',
  gold: 'Gold band',
  woven: 'Woven band',
};

export const HIPPO_COLORS: readonly [hex: string, name: string][] = [
  ['#5b8fa3', 'Pond blue'],
  ['#c8553d', 'Terracotta'],
  ['#6a9975', 'Sage'],
  ['#d98e54', 'Apricot'],
  ['#8e6aa8', 'Plum'],
  ['#c46b7d', 'Berry'],
  ['#d4a946', 'Honey'],
  ['#5d6d7e', 'Slate'],
];

export interface CategoryDef {
  id: string;
  label: string;
  icon: string;
  color: string;
  finish: MarbleFinish;
  description?: string;
}

export type ClaimFieldType = 'text' | 'textarea' | 'select' | 'checkbox' | 'date';

export interface ClaimFieldDef {
  id: string;
  label: string;
  type: ClaimFieldType;
  required?: boolean;
  placeholder?: string;
  options?: string[];
  help?: string;
}

export interface BowlRules {
  /** How long a caught marble stays reserved in a player's tray before returning to the bowl. */
  holdSeconds: number;
  /** Maximum marbles one player can hold in their tray simultaneously. */
  maxHeldPerPlayer: number;
  /** Optional hard cap on total active claims per player (null = unlimited). */
  maxClaimsPerPlayer: number | null;
  /** Optional soft-goal choices presented on join (e.g. [1, 2, 3]). Empty/omitted disables soft goals. */
  goalOptions?: number[];
  /** Label describing the soft goal unit (e.g. "items", "shifts", "tasks"). */
  goalUnit?: string;
  /** Allow players to cancel a confirmed claim and return the marble to the bowl. */
  allowCancel: boolean;
  /** Allow players to edit their confirmed claim fields. */
  allowEditClaim: boolean;
  /** Mark returned marbles as urgent (glowing halo) when a claim is cancelled. */
  markCancelledUrgent: boolean;
  /** Minimum ms between lunges per player. */
  lungeCooldownMs: number;
  /** Auto-wipe grace period in days for hosted Durable Objects. */
  autoExpireDays: number;
  /** Whether friendly local AI visitor hippos play along when fewer than 3 real players are present. */
  visitors: boolean;
}

export const DEFAULT_RULES: BowlRules = {
  holdSeconds: 300, // 5 minutes: generous to inspect, prevents launch-rush hoarding
  maxHeldPerPlayer: 8,
  maxClaimsPerPlayer: null,
  goalOptions: [1, 2, 3],
  goalUnit: 'items',
  allowCancel: true,
  allowEditClaim: true,
  markCancelledUrgent: true,
  lungeCooldownMs: 500,
  autoExpireDays: 30,
  visitors: true,
};

export interface BowlConfig {
  title: string;
  subtitle?: string;
  instructions?: string;
  categories: CategoryDef[];
  claimFields: ClaimFieldDef[];
  rules: BowlRules;
}

export type ItemState = 'pool' | 'held' | 'claimed' | 'completed' | 'removed';

export interface BowlItemInput {
  id?: string;
  label: string;
  categoryId: string;
  icon?: string;
  color?: string;
  finish?: MarbleFinish;
  tag?: string;
  description?: string;
  size?: 'normal' | 'small';
  urgent?: boolean;
  claimFields?: ClaimFieldDef[];
  meta?: Record<string, unknown>;
}

export interface BowlItem {
  id: string;
  label: string;
  categoryId: string;
  icon?: string;
  color?: string;
  finish?: MarbleFinish;
  tag?: string;
  description?: string;
  size: 'normal' | 'small';
  urgent: boolean;
  claimFields?: ClaimFieldDef[];
  meta?: Record<string, unknown>;
  state: ItemState;
  heldBy?: string;
  heldUntil?: number;
}

export interface Player {
  id: string;
  name: string;
  color: string;
  goal?: number;
  contact?: string;
  devices: string[];
  secret: string;
  code: string;
  lastSeen: number;
}

export type ClaimFieldValues = Record<string, string | boolean>;

export interface Claim {
  id: string;
  itemId: string;
  playerId: string;
  fields: ClaimFieldValues;
  status: 'claimed' | 'completed' | 'cancelled';
  token: string;
  claimedAt: number;
  completedAt?: number;
}

export interface BowlEvent {
  time: number;
  actor: string;
  action: string;
  itemId?: string;
  detail?: string;
}

export interface LungeEvent {
  playerId: string;
  angle: number;
  time: number;
  caught: boolean;
}

export interface Bowl {
  id: string;
  createdAt: number;
  config: BowlConfig;
  tokens: { player: string; host: string };
  items: BowlItem[];
  players: Player[];
  claims: Claim[];
  nextItemSeq: number;
}

// ---------- Projections (Views) ----------

export interface ItemView {
  id: string;
  label: string;
  categoryId: string;
  categoryLabel: string;
  icon: string;
  color: string;
  finish: MarbleFinish;
  tag?: string;
  description?: string;
  size: 'normal' | 'small';
  urgent: boolean;
  claimFields: ClaimFieldDef[];
  meta?: Record<string, unknown>;
}

export interface HeldItemView extends ItemView {
  heldUntil: number;
}

export interface ClaimView {
  id: string;
  item: ItemView;
  playerId: string;
  playerName: string;
  fields: ClaimFieldValues;
  status: 'claimed' | 'completed';
  token: string;
  claimedAt: number;
  completedAt?: number;
}

export interface PlayerActorView {
  id: string;
  name: string;
  color: string;
  online: boolean;
  lastSeen: number;
  claimedCount: number;
  claims: { itemId: string; label: string; categoryLabel: string; tag?: string; status: 'claimed' | 'completed' }[];
}

/** Safe view sent to players. Contains no host token, no other players' secrets/codes/contacts. */
export interface PlayerView {
  role: 'player';
  bowlId: string;
  now: number;
  config: BowlConfig;
  items: ItemView[];
  players: PlayerActorView[];
  lunges: LungeEvent[];
  heldByOthers: number;
  totalItems: number;
  claimedTotal: number;
  sharedLink: string;
  viaPersonalLink?: boolean;
  me: null | {
    id: string;
    name: string;
    color: string;
    goal?: number;
    contact?: string;
    held: HeldItemView[];
    claims: ClaimView[];
    link?: string;
    code?: string;
  };
}

/** View sent to the bowl host/organizer. Player secrets and come-back codes are stripped from `bowl.players`. */
export interface HostView {
  role: 'host';
  bowlId: string;
  now: number;
  bowl: Omit<Bowl, 'players'> & {
    players: Omit<Player, 'secret' | 'code'>[];
  };
  links: { player: string; host: string };
  playerLinks: Record<string, string>;
  stats: {
    pool: number;
    held: number;
    claimed: number;
    completed: number;
    removed: number;
    onlinePlayers: number;
  };
  events: BowlEvent[];
}

export interface ClaimCardView {
  role: 'claim';
  bowlId: string;
  bowlTitle: string;
  claim: ClaimView;
  sharedLink: string;
}

// ---------- Results, Refusals & Hooks ----------

export type Refusal =
  | 'taken'
  | 'gone'
  | 'tray-full'
  | 'claim-limit'
  | 'rate'
  | 'not-joined'
  | 'not-yours'
  | 'missing-detail'
  | 'not-allowed'
  | 'custom';

export type Result<T = Record<string, never>> =
  | ({ ok: true } & T)
  | { ok: false; reason: Refusal; message: string; fieldId?: string };

export interface Out<T = Record<string, never>> {
  bowl: Bowl;
  events: BowlEvent[];
  result: Result<T>;
}

/**
 * Optional pure extension hooks for domain-specific rules without coupling @pond-pick/core to any domain.
 * Return null to allow, or a refusal object to reject cleanly.
 */
export interface RuleHooks {
  canCatch?(bowl: Bowl, player: Player, item: BowlItem, now: number): { reason: Refusal; message: string } | null;
  canConfirm?(
    bowl: Bowl,
    player: Player,
    item: BowlItem,
    fields: ClaimFieldValues,
    now: number,
  ): { reason: Refusal; message: string; fieldId?: string } | null;
}

export type HostOp =
  | { op: 'add-item'; item: BowlItemInput }
  | { op: 'remove-item'; itemId: string }
  | { op: 'toggle-urgent'; itemId: string }
  | { op: 'cancel-claim'; itemId: string }
  | { op: 'mark-completed'; itemId: string }
  | { op: 'reopen-claim'; itemId: string }
  | { op: 'update-config'; config: Partial<Pick<BowlConfig, 'title' | 'subtitle' | 'instructions'>> & { rules?: Partial<BowlRules> } };

export const PATHS = {
  player: (token: string) => `/play#${token}`,
  host: (token: string) => `/host#${token}`,
  claim: (token: string) => `/play#claim:${token}`,
};
