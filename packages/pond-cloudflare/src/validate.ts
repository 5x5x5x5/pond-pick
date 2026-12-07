// Input validation for hosted bowls, keeping open bowl creation safe with clear bounds.
import {
  MARBLE_FINISHES,
  type BowlConfig,
  type BowlItemInput,
  type ClaimFieldValues,
  type MarbleFinish,
} from '@pond-pick/core';

export const str = (v: unknown, max: number, min = 0): v is string =>
  typeof v === 'string' && v.length >= min && v.length <= max;

export const opt = (v: unknown, ok: (x: unknown) => boolean): boolean => v === undefined || ok(v);
export const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isHexColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
export const isFinish = (v: unknown): v is MarbleFinish =>
  typeof v === 'string' && (MARBLE_FINISHES as readonly string[]).includes(v);

const FIELD_TYPES = new Set(['text', 'textarea', 'select', 'checkbox', 'date']);

export function checkItemInput(item: unknown, validCategories: Set<string>): string | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return 'item must be an object';
  const m = item as Record<string, unknown>;
  if (!str(m.label, 80, 1) || !m.label.trim()) return 'item.label is required (1–80 chars)';
  if (!str(m.categoryId, 40, 1) || !validCategories.has(m.categoryId)) return `unknown categoryId "${String(m.categoryId)}"`;
  if (!opt(m.icon, (x) => str(x, 12, 1))) return 'invalid item.icon';
  if (!opt(m.color, isHexColor)) return 'invalid item.color';
  if (!opt(m.finish, isFinish)) return 'invalid item.finish';
  if (!opt(m.tag, (x) => str(x, 24))) return 'invalid item.tag';
  if (!opt(m.description, (x) => str(x, 300))) return 'invalid item.description';
  if (!opt(m.size, (x) => x === 'normal' || x === 'small')) return 'invalid item.size';
  if (!opt(m.urgent, (x) => typeof x === 'boolean')) return 'invalid item.urgent';
  return null;
}

export function checkBowlCreate(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'body must be an object';
  const { config, items } = body as { config?: unknown; items?: unknown };
  if (!config || typeof config !== 'object' || Array.isArray(config)) return 'config is required';
  const c = config as Record<string, unknown>;

  if (!str(c.title, 80, 1) || !c.title.trim()) return 'config.title is required (1–80 chars)';
  if (!opt(c.subtitle, (x) => str(x, 160))) return 'invalid config.subtitle';
  if (!opt(c.instructions, (x) => str(x, 400))) return 'invalid config.instructions';

  if (!Array.isArray(c.categories) || c.categories.length < 1 || c.categories.length > 20) {
    return 'config.categories must have 1–20 entries';
  }
  const catIds = new Set<string>();
  for (const cat of c.categories) {
    if (!cat || typeof cat !== 'object' || Array.isArray(cat)) return 'invalid category';
    const x = cat as Record<string, unknown>;
    if (!str(x.id, 40, 1) || !/^[a-zA-Z0-9_-]+$/.test(x.id)) return 'invalid category.id';
    if (catIds.has(x.id)) return `duplicate category.id "${x.id}"`;
    catIds.add(x.id);
    if (!str(x.label, 40, 1)) return 'invalid category.label';
    if (!str(x.icon, 12, 1)) return 'invalid category.icon';
    if (!isHexColor(x.color)) return 'invalid category.color';
    if (!isFinish(x.finish)) return 'invalid category.finish';
    if (!opt(x.description, (d) => str(d, 160))) return 'invalid category.description';
  }

  if (!Array.isArray(c.claimFields) || c.claimFields.length > 12) {
    return 'config.claimFields must be an array of at most 12 fields';
  }
  const fieldIds = new Set<string>();
  for (const field of c.claimFields) {
    if (!field || typeof field !== 'object' || Array.isArray(field)) return 'invalid claimField';
    const f = field as Record<string, unknown>;
    if (!str(f.id, 40, 1) || !/^[a-zA-Z0-9_-]+$/.test(f.id)) return 'invalid claimField.id';
    if (fieldIds.has(f.id)) return `duplicate claimField.id "${f.id}"`;
    fieldIds.add(f.id);
    if (!str(f.label, 80, 1)) return 'invalid claimField.label';
    if (!str(f.type, 20, 1) || !FIELD_TYPES.has(f.type)) return 'invalid claimField.type';
    if (!opt(f.required, (r) => typeof r === 'boolean')) return 'invalid claimField.required';
    if (!opt(f.placeholder, (p) => str(p, 120))) return 'invalid claimField.placeholder';
    if (!opt(f.help, (h) => str(h, 200))) return 'invalid claimField.help';
    if (!opt(f.options, (o) => Array.isArray(o) && o.length <= 20 && o.every((s) => str(s, 60, 1)))) {
      return 'invalid claimField.options';
    }
  }

  if (c.rules !== undefined) {
    if (!c.rules || typeof c.rules !== 'object' || Array.isArray(c.rules)) return 'invalid config.rules';
    const r = c.rules as Record<string, unknown>;
    if (!opt(r.holdSeconds, (x) => num(x) && x >= 30 && x <= 3600)) return 'holdSeconds must be 30..3600';
    if (!opt(r.maxHeldPerPlayer, (x) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 20)) {
      return 'maxHeldPerPlayer must be 1..20';
    }
    if (!opt(r.maxClaimsPerPlayer, (x) => x === null || (Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 100))) {
      return 'invalid maxClaimsPerPlayer';
    }
    if (!opt(r.goalOptions, (x) => Array.isArray(x) && x.length <= 6 && x.every((n) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 50))) {
      return 'invalid goalOptions';
    }
    if (!opt(r.goalUnit, (x) => str(x, 30, 1))) return 'invalid goalUnit';
    if (!opt(r.allowCancel, (x) => typeof x === 'boolean')) return 'invalid allowCancel';
    if (!opt(r.allowEditClaim, (x) => typeof x === 'boolean')) return 'invalid allowEditClaim';
    if (!opt(r.markCancelledUrgent, (x) => typeof x === 'boolean')) return 'invalid markCancelledUrgent';
    if (!opt(r.lungeCooldownMs, (x) => num(x) && x >= 100 && x <= 5000)) return 'invalid lungeCooldownMs';
    if (!opt(r.autoExpireDays, (x) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 180)) {
      return 'invalid autoExpireDays';
    }
    if (!opt(r.visitors, (x) => typeof x === 'boolean')) return 'invalid visitors';
  }

  if (!Array.isArray(items) || items.length < 1 || items.length > 200) {
    return 'items must contain 1–200 items';
  }
  for (const item of items) {
    const err = checkItemInput(item, catIds);
    if (err) return err;
  }
  return null;
}

export function checkClaimFields(v: unknown): v is ClaimFieldValues {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const entries = Object.entries(v);
  if (entries.length > 20) return false;
  return entries.every(([k, val]) => str(k, 40, 1) && (typeof val === 'boolean' || str(val, 500)));
}

export type CreateBowlBody = { config: BowlConfig; items: BowlItemInput[] };
