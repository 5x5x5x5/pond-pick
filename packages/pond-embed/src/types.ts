// Stateless Action Bowl contract: three built-in action categories (Sign up, Send a message, Donate) + safe link helpers.
import type { MarbleFinish } from '@pond-pick/3d';

export type BuiltinActionCategory = 'signup' | 'message' | 'donate';

export interface ActionCategoryDef {
  id: string;
  label: string;
  icon: string;
  color: string;
  finish: MarbleFinish;
  defaultCta: string;
}

export const BUILTIN_CATEGORIES: Record<BuiltinActionCategory, ActionCategoryDef> = {
  signup: {
    id: 'signup',
    label: 'Sign up',
    icon: '✍️',
    color: '#2a6f7c',
    finish: 'clear',
    defaultCta: 'Open sign-up ↗',
  },
  message: {
    id: 'message',
    label: 'Send a message',
    icon: '💌',
    color: '#c8553d',
    finish: 'striped',
    defaultCta: 'Send message ↗',
  },
  donate: {
    id: 'donate',
    label: 'Donate',
    icon: '💛',
    color: '#d4a946',
    finish: 'gold',
    defaultCta: 'Donate via Stripe ↗',
  },
};

export const EMBED_HIPPO_COLORS: readonly string[] = [
  '#5b8fa3',
  '#c8553d',
  '#6a9975',
  '#d98e54',
  '#8e6aa8',
  '#c46b7d',
  '#d4a946',
];

export interface ActionMarble {
  id?: string;
  /** Short title shown on the marble pill and Action Card. */
  title: string;
  /** Built-in ('signup' | 'message' | 'donate') or any custom category id. */
  category: BuiltinActionCategory | (string & {});
  /** Longer description shown on hover and inside the collected Action Card. */
  description?: string;
  /** Short pill badge (e.g. "Sat 9am", "$25", "2 min"). */
  tag?: string;
  /** Direct destination URL (https://..., mailto:..., sms:...). */
  url?: string;
  /** Convenience for 'message' marbles: builds a mailto: link automatically. */
  mailto?: string;
  /** Convenience for 'message' marbles: builds an sms: link automatically. */
  sms?: string;
  /** Optional prefilled email subject (used with `mailto`). */
  subject?: string;
  /** Optional prefilled message body (used with `mailto` or `sms`, and enables one-click Copy Text). */
  body?: string;
  /** Custom button text (defaults to category's default CTA). */
  ctaLabel?: string;
  /** Visual overrides (otherwise inherited from category). */
  icon?: string;
  color?: string;
  finish?: MarbleFinish;
  size?: 'normal' | 'small';
  urgent?: boolean;
}

export interface ActionBowlConfig {
  /** Optional heading shown above the bowl (omit for frameless inline embeds). */
  title?: string;
  /** Optional short helper line under the title. */
  subtitle?: string;
  /** Initial hippo color hex (visitors can cycle colors in 1 click). */
  hippoColor?: string;
  /** Show friendly local AI visitor hippos that grab & spit back (default: true). */
  visitors?: boolean;
  /** Maximum collected cards allowed in the tray at once (default: 10). */
  maxCollected?: number;
  /** Optional custom or overridden category definitions. */
  categories?: ActionCategoryDef[];
  /** The action marbles swimming in the bowl. */
  actions: ActionMarble[];
}

export interface ResolvedAction {
  id: string;
  title: string;
  category: string;
  categoryLabel: string;
  description?: string;
  tag?: string;
  href: string | null;
  isExternalWeb: boolean;
  copyText?: string;
  ctaLabel: string;
  icon: string;
  color: string;
  finish: MarbleFinish;
  size: 'normal' | 'small';
  urgent: boolean;
}

export interface ActionBowlHandle {
  update(config: ActionBowlConfig): void;
  spitAll(): void;
  stir(): void;
  destroy(): void;
}

const SAFE_SCHEMES = new Set(['https:', 'http:', 'mailto:', 'sms:']);

/** Sanitize any user-provided link so only https, http, mailto, and sms URLs are ever rendered. */
export function sanitizeHref(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return SAFE_SCHEMES.has(parsed.protocol.toLowerCase()) ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Build a safe action href from `url`, `mailto`, or `sms` fields. */
export function resolveActionHref(action: ActionMarble): string | null {
  if (action.url) return sanitizeHref(action.url);
  if (action.mailto?.trim()) {
    const params = new URLSearchParams();
    if (action.subject?.trim()) params.set('subject', action.subject.trim());
    if (action.body?.trim()) params.set('body', action.body.trim());
    const qs = params.toString();
    return sanitizeHref(`mailto:${action.mailto.trim()}${qs ? `?${qs}` : ''}`);
  }
  if (action.sms?.trim()) {
    const body = action.body?.trim();
    const cleanPhone = action.sms.trim().replace(/[^\d+()-]/g, '');
    if (!cleanPhone) return null;
    return sanitizeHref(`sms:${cleanPhone}${body ? `?&body=${encodeURIComponent(body)}` : ''}`);
  }
  return null;
}

export function resolveCategories(config: ActionBowlConfig): ActionCategoryDef[] {
  const map = new Map<string, ActionCategoryDef>();
  for (const c of Object.values(BUILTIN_CATEGORIES)) map.set(c.id, c);
  for (const c of config.categories ?? []) map.set(c.id, c);
  // Only return categories actually used by actions (preserving order), or all 3 built-ins if empty
  const usedIds = new Set(config.actions.map((a) => a.category));
  const used = [...map.values()].filter((c) => usedIds.has(c.id));
  return used.length ? used : Object.values(BUILTIN_CATEGORIES);
}

export function resolveActions(config: ActionBowlConfig): ResolvedAction[] {
  const catMap = new Map<string, ActionCategoryDef>();
  for (const c of Object.values(BUILTIN_CATEGORIES)) catMap.set(c.id, c);
  for (const c of config.categories ?? []) catMap.set(c.id, c);

  return config.actions.map((a, idx) => {
    const cat = catMap.get(a.category) ?? BUILTIN_CATEGORIES.signup;
    const href = resolveActionHref(a);
    return {
      id: a.id?.trim() || `a${idx}`,
      title: a.title.trim() || 'Take action',
      category: a.category,
      categoryLabel: cat.label,
      description: a.description?.trim() || undefined,
      tag: a.tag?.trim() || undefined,
      href,
      isExternalWeb: Boolean(href && (href.startsWith('https:') || href.startsWith('http:'))),
      copyText: a.body?.trim() || undefined,
      ctaLabel: a.ctaLabel?.trim() || cat.defaultCta,
      icon: a.icon?.trim() || cat.icon,
      color: a.color?.trim() || cat.color,
      finish: a.finish ?? cat.finish,
      size: a.size ?? 'normal',
      urgent: Boolean(a.urgent),
    };
  });
}

/** Encode an ActionBowlConfig into a compact URL-safe base64 string for `#cfg=...` iframe embeds. */
export function encodeEmbedConfig(config: ActionBowlConfig): string {
  const bytes = new TextEncoder().encode(JSON.stringify(config));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Decode an ActionBowlConfig from a URL-safe base64 string. Returns null on invalid input. */
export function decodeEmbedConfig(encoded: string): ActionBowlConfig | null {
  try {
    const pad = encoded.length % 4 === 0 ? '' : '='.repeat(4 - (encoded.length % 4));
    const bin = atob(encoded.replace(/-/g, '+').replace(/_/g, '/') + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<ActionBowlConfig>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.actions)) return null;
    return parsed as ActionBowlConfig;
  } catch {
    return null;
  }
}

export const SAMPLE_ACTION_CONFIG: ActionBowlConfig = {
  title: 'Ways to pitch in',
  subtitle: 'Catch any marble that catches your eye — each one unlocks a quick action card below.',
  hippoColor: '#5b8fa3',
  visitors: true,
  actions: [
    {
      title: 'Saturday Park Cleanup',
      category: 'signup',
      tag: 'Sat 9 AM',
      description: 'Join the 2-hour trail cleanup crew. Gloves and coffee provided.',
      url: 'https://example.org/signup/park-cleanup',
      ctaLabel: 'Sign up for Saturday ↗',
      urgent: true,
    },
    {
      title: 'Join the Volunteer List',
      category: 'signup',
      tag: '2 min',
      description: 'Get occasional invites for neighborhood build days and workshops.',
      url: 'https://example.org/signup/volunteers',
    },
    {
      title: 'RSVP for Community Dinner',
      category: 'signup',
      tag: 'Fri 6 PM',
      size: 'small',
      description: 'Let us know how many seats to save for Friday evening.',
      url: 'https://example.org/signup/dinner',
    },
    {
      title: 'Email the Organizers',
      category: 'message',
      tag: 'Email',
      description: 'Have a question, idea, or skill to offer? Drop a quick note.',
      mailto: 'hello@example.org',
      subject: 'Count me in!',
      body: 'Hi there! I saw the action bowl and would love to help out with...',
      ctaLabel: 'Open email draft ↗',
    },
    {
      title: 'Text a Neighbor Update',
      category: 'message',
      tag: 'SMS',
      size: 'small',
      description: 'Send a quick hello or share this page with a friend.',
      sms: '+15550199',
      body: 'Hey! Check out these quick ways we can help out this weekend.',
      ctaLabel: 'Open text message ↗',
    },
    {
      title: 'Encourage a Friend',
      category: 'message',
      tag: 'Quick note',
      size: 'small',
      description: 'Send a 2-sentence note of encouragement to someone on the team.',
      mailto: 'team@example.org',
      subject: 'Thinking of you!',
      body: 'Just wanted to send a quick note to say thank you for everything you do!',
    },
    {
      title: 'Sponsor a Tool Kit',
      category: 'donate',
      tag: '$25',
      description: 'Covers gloves, trash grabbers, and supplies for one volunteer.',
      url: 'https://buy.stripe.com/test_toolkit_example',
      ctaLabel: 'Donate $25 via Stripe ↗',
      urgent: true,
    },
    {
      title: 'Coffee & Snacks Fund',
      category: 'donate',
      tag: '$15',
      size: 'small',
      description: 'Keeps volunteers fueled with warm coffee and pastries.',
      url: 'https://buy.stripe.com/test_coffee_example',
      ctaLabel: 'Chip in $15 via Stripe ↗',
    },
    {
      title: 'General Community Fund',
      category: 'donate',
      tag: 'Any amount',
      description: '100% goes straight toward neighborhood projects and mutual aid.',
      url: 'https://buy.stripe.com/test_general_example',
      ctaLabel: 'Donate via Stripe ↗',
    },
  ],
};
