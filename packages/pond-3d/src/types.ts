// Pure visual contract for @pond-pick/3d. Zero dependency on @pond-pick/core or any domain model.

export type Tier = 'high' | 'medium' | 'low';

export type MarbleFinish = 'clear' | 'frosted' | 'striped' | 'gold' | 'woven';

export interface MarbleVisual {
  id: string;
  label: string;
  icon: string;
  color: string;
  finish: MarbleFinish;
  /** Short pill badge (e.g. "Sat 9am", "P1", "10 min"). */
  tag?: string;
  /** Optional secondary line (e.g. category name or brief description) for hover tooltips. */
  subtitle?: string;
  /** Optional category identifier used by setFilter(). */
  category?: string;
  size?: 'normal' | 'small';
  urgent?: boolean;
}

export interface HippoActor {
  id: string;
  name: string;
  color: string;
  online: boolean;
  /** Higher priority actors are seated on the rim first when total players exceed maxOthers. */
  priority?: number;
}

export interface LungeVisual {
  actorId: string;
  angle: number;
  time: number;
  caught: boolean;
}

export interface PondSceneState {
  marbles: MarbleVisual[];
  /** Marbles currently held by the local player, displayed beside their hippo on the table. */
  held?: MarbleVisual[];
  me?: {
    color: string;
    heldCount?: number;
  };
  others: HippoActor[];
  lunges?: LungeVisual[];
}

export interface PondHover {
  marble: MarbleVisual;
  x: number;
  y: number;
  rPx: number;
  held: boolean;
}

export interface Pond3DOptions {
  /** Called when the hippo's mouth catches a marble. Resolve false to spit it back out. */
  onCatch(marbleId: string, angle: number): Promise<boolean>;
  /** Called when a lunge touches no marble. */
  onMiss?(angle: number): void;
  /** Called once FPS auto-tiering settles, and on every subsequent tier change. */
  onTier?(tier: Tier): void;
  /** Called when a non-touch pointer hovers over a marble in the bowl or beside your hippo. */
  onHover?(info: PondHover | null): void;
  /**
   * Optional friendly local AI visitor hippos that lunge & always spit back when fewer than 3 real players exist.
   * Pass `false` to disable, `true` for default playful visitors, or a custom array.
   */
  visitors?: boolean | HippoActor[];
  /** Minimum ms between lunges (default 500). */
  lungeCooldownMs?: number;
  /** Maximum other hippos seated around the bowl rim (default 10). */
  maxOthers?: number;
  /** Optional callback that pauses FPS auto-tier measurement while a modal/tutorial is open. */
  isPausedForAutoTier?: () => boolean;
  /** Custom ARIA description for the canvas element. */
  ariaLabel?: string;
}

export interface Pond3DHandle {
  setState(state: PondSceneState): void;
  setTier(tier: Tier): void;
  stir(): void;
  setCalm(calm: boolean): void;
  setMuted(muted: boolean): void;
  /** Spotlight marbles matching this category id (null clears spotlight). */
  setFilter(category: string | null): void;
  destroy(): void;
}
