import { describe, expect, it } from 'vitest';
import { getPreset } from '@pond-pick/core';
import { checkBowlCreate, checkClaimFields } from '../src/validate';

describe('pond-cloudflare validation', () => {
  it('accepts all built-in presets', () => {
    for (const id of ['potluck', 'volunteer', 'chores', 'bugbash']) {
      const p = getPreset(id);
      expect(checkBowlCreate({ config: p.config, items: p.items })).toBeNull();
    }
  });

  it('rejects oversized item lists, bad colors, and unknown categories', () => {
    const p = getPreset('potluck');
    expect(checkBowlCreate({ config: p.config, items: [] })).toContain('1–200');
    expect(
      checkBowlCreate({
        config: { ...p.config, categories: [{ ...p.config.categories[0], color: 'not-hex' }] },
        items: p.items,
      }),
    ).toContain('color');
    expect(
      checkBowlCreate({
        config: p.config,
        items: [{ label: 'Ghost item', categoryId: 'nonexistent' }],
      }),
    ).toContain('unknown categoryId');
  });

  it('validates dynamic claim field payloads', () => {
    expect(checkClaimFields({ what: 'Pasta salad', early: true })).toBe(true);
    expect(checkClaimFields({ nested: { nope: 1 } })).toBe(false);
    expect(checkClaimFields(['not', 'an', 'object'])).toBe(false);
  });
});
