// Cached 84px CanvasTextures for floating marble pills, icon badges, and hippo nameplates.
import { CanvasTexture, LinearFilter, SRGBColorSpace } from 'three';

export interface LabelTex {
  tex: CanvasTexture;
  aspect: number; // width / height
}

const H = 84;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const INK = '#2b2622';
const cache = new Map<string, LabelTex>();

function make(key: string, draw: (ctx: CanvasRenderingContext2D, measure: boolean) => number): LabelTex {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  c.height = H;
  c.width = Math.max(1, Math.ceil(draw(ctx, true)));
  draw(ctx, false);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearFilter;
  tex.generateMipmaps = false;
  const out = { tex, aspect: c.width / c.height };
  cache.set(key, out);
  return out;
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
}

function truncate(s: string, max = 26): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

export function labelTexture(icon: string, rawLabel: string, tag: string, accent: string): LabelTex {
  const label = truncate(rawLabel);
  return make(`L|${icon}|${label}|${tag}|${accent}`, (ctx, measure) => {
    const big = `600 ${H * 0.46}px ${FONT}`;
    const small = `700 ${H * 0.34}px ${FONT}`;
    ctx.font = big;
    const iconW = ctx.measureText(icon).width;
    const textW = ctx.measureText(label).width;
    ctx.font = small;
    const tagW = tag ? ctx.measureText(tag).width + H * 0.36 : 0;
    const pad = H * 0.24;
    const w = pad + iconW + H * 0.12 + textW + (tag ? H * 0.16 + tagW : 0) + pad;
    if (measure) return w;
    pill(ctx, 1, 2, w - 2, H - 4, 'rgba(255, 250, 240, 0.86)');
    ctx.strokeStyle = accent;
    ctx.lineWidth = H * 0.06;
    ctx.beginPath();
    ctx.roundRect(H * 0.04, H * 0.05, w - H * 0.08, H * 0.9, H * 0.45);
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.font = big;
    ctx.fillStyle = INK;
    ctx.fillText(icon, pad, H * 0.53);
    ctx.fillText(label, pad + iconW + H * 0.12, H * 0.54);
    if (tag) {
      const x = pad + iconW + H * 0.12 + textW + H * 0.16;
      pill(ctx, x, H * 0.2, tagW, H * 0.6, INK);
      ctx.font = small;
      ctx.fillStyle = '#fffaf0';
      ctx.fillText(tag, x + H * 0.18, H * 0.52);
    }
    return w;
  });
}

export function iconTexture(icon: string, accent: string): LabelTex {
  return make(`I|${icon}|${accent}`, (ctx, measure) => {
    if (measure) return H;
    ctx.fillStyle = 'rgba(255, 250, 240, 0.88)';
    ctx.beginPath();
    ctx.arc(H / 2, H / 2, H / 2 - 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = H * 0.06;
    ctx.stroke();
    ctx.font = `${H * 0.58}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, H / 2, H * 0.54);
    return H;
  });
}

export function nameTexture(name: string, color: string, asleep: boolean): LabelTex {
  const text = asleep ? `${truncate(name, 16)} · zzz` : truncate(name, 18);
  return make(`N|${text}|${color}`, (ctx, measure) => {
    const font = `700 ${H * 0.5}px ${FONT}`;
    ctx.font = font;
    const w = ctx.measureText(text).width + H * 0.6;
    if (measure) return w;
    pill(ctx, 1, 2, w - 2, H - 4, color);
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = luminance(color) > 0.55 ? INK : '#fffaf0';
    ctx.fillText(text, H * 0.3, H * 0.54);
    return w;
  });
}

function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

export function disposeLabels(): void {
  for (const l of cache.values()) l.tex.dispose();
  cache.clear();
}
