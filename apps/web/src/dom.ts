// Lightweight zero-framework DOM helpers, recent-bowl persistence, and clipboard utilities.

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

export type Child = Node | string | number | false | null | undefined;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, unknown> | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      } else if (k === 'class') {
        el.className = String(v);
      } else if (k === 'style') {
        el.setAttribute('style', String(v));
      } else if (v === true) {
        el.setAttribute(k, '');
      } else {
        el.setAttribute(k, String(v));
      }
    }
  }
  for (const ch of children.flat()) {
    if (ch === undefined || ch === null || ch === false) continue;
    el.append(typeof ch === 'string' || typeof ch === 'number' ? document.createTextNode(String(ch)) : ch);
  }
  return el;
}

const memo = new WeakMap<HTMLElement, string>();

/** Re-renders `container` only when JSON-serialized `key` changes (prevents clobbering active inputs). */
export function render(container: HTMLElement, key: unknown, build: () => Node | Node[]): void {
  const sig = JSON.stringify(key);
  if (memo.get(container) === sig) return;
  memo.set(container, sig);
  const res = build();
  container.replaceChildren(...(Array.isArray(res) ? res : [res]));
}

export function say(text: string): void {
  const el = document.getElementById('status');
  if (el) el.textContent = text;
}

export function getDeviceId(): string {
  const key = 'pond-pick:device';
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(key, id);
  }
  return id;
}

export function copyButton(text: string, label = 'Copy', cls = 'secondary'): HTMLButtonElement {
  const btn = h('button', { type: 'button', class: cls }, label);
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = 'Copied!';
      setTimeout(() => (btn.textContent = label), 1800);
    } catch {
      prompt('Copy this:', text);
    }
  });
  return btn;
}

export function fmtLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${String(rem).padStart(2, '0')}s left` : `${rem}s left`;
}

export interface RecentBowl {
  id: string;
  title: string;
  mode: 'local' | 'remote';
  role: 'player' | 'host';
  path: string;
  playerName?: string;
}

const RECENT_KEY = 'pond-pick:recent';

export function loadRecent(): RecentBowl[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x) => x && typeof x.path === 'string' && typeof x.title === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberBowl(entry: RecentBowl): void {
  try {
    const prev = loadRecent().filter((x) => !(x.id === entry.id && x.role === entry.role && x.mode === entry.mode));
    localStorage.setItem(RECENT_KEY, JSON.stringify([entry, ...prev].slice(0, 8)));
  } catch {}
}

export function forgetBowl(id: string, role: string, mode: string): void {
  try {
    const next = loadRecent().filter((x) => !(x.id === id && x.role === role && x.mode === mode));
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {}
}

/** Protect URL #fragment tokens from being clobbered by same-page anchor links. */
export function protectFragmentLinks(): void {
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest?.('a[href^="#"]');
    if (!a) return;
    const href = a.getAttribute('href')!;
    const target = document.getElementById(href.slice(1));
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: 'smooth' });
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  });
}
