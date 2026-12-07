// Crypto helpers, URL-safe tokens, 3-word come-back phrases, and constant-time comparison.

/** URL-safe base64 without padding. */
export function b64u(bytes: number): string {
  const arr = crypto.getRandomValues(new Uint8Array(bytes));
  let bin = '';
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 128 short, friendly, easy-to-spell words -> 128^3 = 2,097,152 three-word come-back phrases. */
const WORDS = [
  'acorn', 'alder', 'amber', 'anchor', 'aspen', 'aster', 'atlas', 'autumn',
  'badge', 'bamboo', 'beacon', 'birch', 'bloom', 'breeze', 'bridge', 'brook',
  'cabin', 'canyon', 'cedar', 'chalk', 'clover', 'cobalt', 'comet', 'coral',
  'cove', 'cozy', 'creek', 'crest', 'crown', 'crystal', 'daisy', 'dawn',
  'delta', 'drift', 'dune', 'dusk', 'earth', 'echo', 'elder', 'ember',
  'fable', 'falcon', 'fern', 'field', 'finch', 'fjord', 'flame', 'flora',
  'flute', 'forest', 'frost', 'garden', 'glade', 'glint', 'granite', 'grove',
  'harbor', 'haven', 'hazel', 'hearth', 'heron', 'hippo', 'hollow', 'horizon',
  'indigo', 'iris', 'island', 'ivory', 'jasper', 'juniper', 'kayak', 'kelp',
  'lagoon', 'lantern', 'larch', 'laurel', 'lichen', 'lilac', 'linen', 'lotus',
  'magnet', 'maple', 'marble', 'marsh', 'meadow', 'mist', 'moon', 'moss',
  'nebula', 'north', 'oak', 'oasis', 'ochre', 'olive', 'opal', 'orbit',
  'orchid', 'osprey', 'otter', 'pebble', 'petal', 'pine', 'plume', 'pond',
  'poppy', 'prism', 'quartz', 'quilt', 'rain', 'raven', 'reed', 'ripple',
  'river', 'robin', 'sage', 'shell', 'shore', 'spruce', 'star', 'stone',
  'stream', 'summit', 'sunny', 'thistle', 'timber', 'tulip', 'valley', 'willow',
] as const;

export function phrase(): string {
  const idx = crypto.getRandomValues(new Uint8Array(3));
  return `${WORDS[idx[0] & 127]}-${WORDS[idx[1] & 127]}-${WORDS[idx[2] & 127]}`;
}

/** Normalize a user-entered come-back phrase so spaces, hyphens, underscores, and case all match. */
export function normalizeCode(s: string): string {
  return s.trim().toLowerCase().replace(/[\s_-]+/g, '-');
}

/** Constant-time string comparison so timing does not leak prefix matches. */
export function safeEqual(a: string, b: string): boolean {
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return d === 0;
}
