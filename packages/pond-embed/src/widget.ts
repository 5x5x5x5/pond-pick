// Stateless 3D Hippo Action Bowl renderer (works inside Shadow DOM or any HTMLElement).
import { mountPond3D, type MarbleVisual, type Pond3DHandle, type PondHover } from '@pond-pick/3d';
import {
  EMBED_HIPPO_COLORS,
  resolveActions,
  resolveCategories,
  type ActionBowlConfig,
  type ActionBowlHandle,
  type ActionCategoryDef,
  type ResolvedAction,
} from './types';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, unknown> | null,
  ...children: (Node | string | false | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      else if (k === 'class') node.className = String(v);
      else if (k === 'style') node.setAttribute('style', String(v));
      else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, String(v));
    }
  }
  for (const c of children.flat()) {
    if (c === undefined || c === null || c === false) continue;
    node.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

function toVisual(a: ResolvedAction): MarbleVisual {
  return {
    id: a.id,
    label: a.title,
    icon: a.icon,
    color: a.color,
    finish: a.finish,
    tag: a.tag,
    subtitle: a.description ? `${a.categoryLabel} — ${a.description}` : a.categoryLabel,
    category: a.category,
    size: a.size,
    urgent: a.urgent,
  };
}

export interface MountActionBowlCallbacks {
  onCatch?(action: ResolvedAction): void;
  onSpit?(action: ResolvedAction): void;
  onActionClick?(action: ResolvedAction): void;
}

export function mountActionBowl(
  container: HTMLElement | ShadowRoot,
  initialConfig: ActionBowlConfig,
  callbacks: MountActionBowlCallbacks = {},
): ActionBowlHandle {
  let config = initialConfig;
  let actions = resolveActions(config);
  let categories = resolveCategories(config);
  let maxCollected = config.maxCollected ?? 10;

  let colorIdx = Math.max(0, EMBED_HIPPO_COLORS.indexOf(config.hippoColor ?? EMBED_HIPPO_COLORS[0]));
  let hippoColor = config.hippoColor ?? EMBED_HIPPO_COLORS[colorIdx];
  let collected: string[] = [];
  const opened = new Set<string>();
  let filterCat: string | null = null;
  let listMode = false;
  let pondFailed = false;
  let muted = false;
  let pond: Pond3DHandle | null = null;
  let destroyed = false;

  // Build skeleton once
  const wrap = el('div', { class: 'wrap' });
  const head = el('div', { class: 'head' });
  const titleGroup = el('div');
  const titleEl = el('h2');
  const subEl = el('p');
  titleGroup.append(titleEl, subEl);
  const modeBtn = el('button', { type: 'button', class: 'mode-toggle' }, 'List view');
  head.append(titleGroup, modeBtn);

  const stage = el('div', { class: 'stage' });
  const canvasSlot = el('div', { class: 'canvas-slot' });
  const hoverTip = el('div', { class: 'hover-tip', role: 'tooltip', hidden: true });
  const hud = el('div', { class: 'hud', 'aria-label': 'Bowl controls' });
  const keySlot = el('div', { class: 'hud-key-slot' });
  const colorBtn = el('button', { type: 'button', class: 'hud-btn icon', title: 'Change hippo color', 'aria-label': 'Change hippo color' });
  const muteBtn = el('button', { type: 'button', class: 'hud-btn icon', 'aria-pressed': 'false', title: 'Mute sound', 'aria-label': 'Mute sound' }, '🔊');
  const hudInfo = el('div', { class: 'hud-group' });
  const spitAllBtn = el('button', { type: 'button', class: 'hud-btn spit', hidden: true }, 'Spit all');
  const stirBtn = el('button', { type: 'button', class: 'hud-btn stir', title: 'Stir the bowl (S)' }, '↻ Stir');

  hud.append(
    el('div', { class: 'hud-top' }, keySlot, el('div', { class: 'hud-group' }, colorBtn, muteBtn)),
    el('div', { class: 'hud-bottom' }, hudInfo, el('div', { class: 'hud-group' }, spitAllBtn, stirBtn)),
  );
  stage.append(canvasSlot, hoverTip, hud);

  const statusBar = el('div', { class: 'status-bar', role: 'status', 'aria-live': 'polite' });
  const filtersBar = el('div', { class: 'filters' });
  const listBox = el('div', { class: 'list-box', hidden: true });
  const traySec = el('div', { class: 'tray' });
  const trayTitle = el('h3', null, 'Your collected actions');
  const traySpitBtn = el('button', { type: 'button', class: 'btn-quiet', hidden: true }, 'Spit all back');
  const trayCards = el('div');
  traySec.append(el('div', { class: 'tray-head' }, trayTitle, traySpitBtn), trayCards);

  wrap.append(head, stage, filtersBar, listBox, statusBar, traySec);
  container.appendChild(wrap);

  const announce = (msg: string) => {
    statusBar.textContent = msg;
  };

  function buildKey(cats: ActionCategoryDef[]) {
    const first = cats[0];
    const btn = el('button', { type: 'button', class: 'hud-btn', 'aria-expanded': 'false' },
      el('span', { class: `dot ${first?.finish ?? 'clear'}`, style: `--c:${first?.color ?? '#2a6f7c'}`, 'aria-hidden': 'true' }),
      'Key ▾');
    const closeBtn = el('button', { type: 'button', class: 'key-close', 'aria-label': 'Close key' }, '×');
    const panel = el('div', { class: 'key-panel', hidden: true },
      el('div', { class: 'key-head' }, el('strong', null, 'What the marbles mean'), closeBtn),
      el('ul', { class: 'key-list' },
        ...cats.map((c) => el('li', null,
          el('span', { class: `dot ${c.finish}`, style: `--c:${c.color}`, 'aria-hidden': 'true' }),
          el('strong', null, `${c.icon} ${c.label}`)))),
      el('div', { style: 'margin-top:.45rem;padding-top:.4rem;border-top:1px solid var(--line);font-size:.76rem;color:var(--muted)' },
        'Drag left/right to aim & release to lunge (or arrows + Space, S to stir).'));

    const toggle = (open: boolean) => {
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    };
    btn.addEventListener('click', () => toggle(panel.hidden));
    closeBtn.addEventListener('click', () => toggle(false));
    canvasSlot.addEventListener('pointerdown', () => { if (!panel.hidden) toggle(false); });
    keySlot.replaceChildren(btn, panel);
  }

  let lastHoverKey: string | null = null;
  function handleHover(info: PondHover | null) {
    if (!info) {
      hoverTip.hidden = true;
      lastHoverKey = null;
      return;
    }
    const key = `${info.marble.id}:${info.held}`;
    if (key !== lastHoverKey) {
      lastHoverKey = key;
      const a = actions.find((x) => x.id === info.marble.id);
      const kids: Node[] = [
        el('div', { class: 'hover-cat' },
          a?.categoryLabel ?? '',
          info.held && el('span', { class: 'hover-badge' }, 'Collected'),
          a?.size === 'small' && el('span', { class: 'hover-badge' }, 'Quick'),
          a?.urgent && el('span', { class: 'hover-badge' }, 'Priority')),
        el('div', { class: 'hover-title' }, `${info.marble.icon} ${info.marble.label}${info.marble.tag ? ` · ${info.marble.tag}` : ''}`),
      ];
      if (a?.description) kids.push(el('div', { class: 'hover-desc' }, a.description));
      hoverTip.replaceChildren(...kids);
    }
    hoverTip.hidden = false;
    const pad = 8;
    const left = Math.max(pad, Math.min(stage.clientWidth - hoverTip.offsetWidth - pad, info.x - hoverTip.offsetWidth / 2));
    const above = info.y - info.rPx - hoverTip.offsetHeight - 10;
    const top = above >= pad ? above : Math.min(stage.clientHeight - hoverTip.offsetHeight - pad, info.y + info.rPx + 10);
    hoverTip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  function catchAction(id: string): boolean {
    const a = actions.find((x) => x.id === id);
    if (!a || collected.includes(id)) return false;
    if (collected.length >= maxCollected) {
      announce(`Tray full (${maxCollected} max) — spit one back to catch more.`);
      return false;
    }
    collected = [id, ...collected];
    announce(`Caught "${a.title}"! Open its action card below.`);
    callbacks.onCatch?.(a);
    draw();
    return true;
  }

  function spitAction(id: string) {
    const a = actions.find((x) => x.id === id);
    collected = collected.filter((x) => x !== id);
    if (a) {
      announce(`Spat "${a.title}" back into the bowl.`);
      callbacks.onSpit?.(a);
    }
    draw();
  }

  function spitAll() {
    if (!collected.length) return;
    const old = [...collected];
    collected = [];
    for (const id of old) {
      const a = actions.find((x) => x.id === id);
      if (a) callbacks.onSpit?.(a);
    }
    announce('Spat all marbles back into the bowl.');
    draw();
  }

  function ensurePond() {
    if (pond || pondFailed || listMode || destroyed) return;
    try {
      pond = mountPond3D(canvasSlot, {
        onCatch: async (id) => catchAction(id),
        onHover: handleHover,
        visitors: config.visitors ?? true,
      });
      pond.setMuted(muted);
    } catch {
      pondFailed = true;
      pond = null;
    }
  }

  function unmountPond() {
    pond?.destroy();
    pond = null;
    handleHover(null);
  }

  function draw() {
    if (destroyed) return;
    const hasTitle = Boolean(config.title?.trim() || config.subtitle?.trim());
    titleEl.textContent = config.title?.trim() ?? '';
    titleEl.hidden = !config.title?.trim();
    subEl.textContent = config.subtitle?.trim() ?? '';
    subEl.hidden = !config.subtitle?.trim();
    titleGroup.hidden = !hasTitle;

    colorBtn.replaceChildren(el('span', { class: 'dot', style: `--c:${hippoColor}`, 'aria-hidden': 'true' }));

    const pool = actions.filter((a) => !collected.includes(a.id));
    const visible = filterCat ? pool.filter((a) => a.category === filterCat) : pool;
    const showList = listMode || pondFailed || pool.length === 0;

    stage.hidden = showList;
    listBox.hidden = !showList;
    modeBtn.hidden = pondFailed || pool.length === 0;
    modeBtn.textContent = listMode ? '← 3D bowl' : 'List view';

    // Filters
    if (categories.length > 1) {
      filtersBar.hidden = false;
      filtersBar.replaceChildren(
        el('button', {
          type: 'button',
          class: `chip${filterCat === null ? ' active' : ''}`,
          onclick: () => ((filterCat = null), draw()),
        }, `All (${pool.length})`),
        ...categories.map((c) => {
          const n = pool.filter((a) => a.category === c.id).length;
          return el('button', {
            type: 'button',
            class: `chip${filterCat === c.id ? ' active' : ''}`,
            onclick: () => ((filterCat = filterCat === c.id ? null : c.id), draw()),
          }, `${c.icon} ${c.label} (${n})`);
        }),
      );
    } else {
      filtersBar.hidden = true;
    }

    // HUD info pill
    if (filterCat) {
      const cat = categories.find((c) => c.id === filterCat);
      hudInfo.replaceChildren(el('button', {
        type: 'button',
        class: 'hud-pill btn',
        onclick: () => ((filterCat = null), draw()),
      }, `${cat?.icon ?? ''} ${cat?.label ?? ''} (${visible.length}) ×`));
    } else {
      hudInfo.replaceChildren(el('span', { class: 'hud-pill hud-hint' }, 'Drag to aim · release to lunge'));
    }

    // Spit all buttons
    spitAllBtn.hidden = collected.length === 0;
    traySpitBtn.hidden = collected.length === 0;
    if (collected.length > 0) {
      spitAllBtn.textContent = collected.length === 1 ? 'Spit back (1)' : `Spit all (${collected.length})`;
    }

    // 3D vs List
    if (showList) {
      if (pool.length === 0) unmountPond();
      if (!visible.length) {
        listBox.replaceChildren(
          el('p', { class: 'tray-empty' },
            pool.length === 0
              ? 'You caught every marble in the bowl! Take action below or spit some back.'
              : 'No marbles left in this category — tap "All" to see the rest.'),
        );
      } else {
        listBox.replaceChildren(el('ul', { class: 'list-ul' },
          ...visible.map((a) => el('li', { class: 'list-row' },
            el('span', { class: 'list-icon', 'aria-hidden': 'true' }, a.icon),
            el('div', { class: 'list-body' },
              el('strong', null, a.title, a.tag ? ` · ${a.tag}` : ''),
              a.description && el('p', null, a.description)),
            el('button', {
              type: 'button',
              class: 'cta',
              style: `--c:${a.color}`,
              onclick: () => catchAction(a.id),
            }, 'Catch')))));
      }
    } else {
      ensurePond();
      const heldActions = collected.map((id) => actions.find((a) => a.id === id)).filter(Boolean) as ResolvedAction[];
      pond?.setState({
        marbles: visible.map(toVisual),
        held: heldActions.map(toVisual),
        me: { color: hippoColor, heldCount: heldActions.length },
        others: [],
      });
    }

    // Action Card Tray
    trayTitle.textContent = collected.length
      ? `Your collected actions (${collected.length})`
      : 'Your collected actions';
    if (!collected.length) {
      trayCards.replaceChildren(el('p', { class: 'tray-empty' },
        'Catch a marble above to inspect it and open its sign-up, message, or donation link.'));
    } else {
      const heldList = collected.map((id) => actions.find((a) => a.id === id)).filter(Boolean) as ResolvedAction[];
      trayCards.replaceChildren(el('div', { class: 'cards' },
        ...heldList.map((a) => {
          const isOpened = opened.has(a.id);
          const ctaNode = a.href
            ? el('a', {
                class: 'cta',
                style: `--c:${a.color}`,
                href: a.href,
                ...(a.isExternalWeb ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
                onclick: () => {
                  opened.add(a.id);
                  callbacks.onActionClick?.(a);
                  draw();
                },
              }, a.ctaLabel)
            : null;

          const copyBtn = a.copyText
            ? el('button', {
                type: 'button',
                class: 'btn-quiet',
                onclick: async (e: Event) => {
                  const btn = e.currentTarget as HTMLButtonElement;
                  try {
                    await navigator.clipboard.writeText(a.copyText!);
                    btn.textContent = 'Copied!';
                    setTimeout(() => (btn.textContent = 'Copy message'), 1600);
                  } catch {
                    announce(a.copyText!);
                  }
                },
              }, 'Copy message')
            : null;

          return el('div', { class: `action-card${isOpened ? ' opened' : ''}` },
            el('div', null,
              el('div', { class: 'card-top' },
                el('span', { class: 'card-icon', 'aria-hidden': 'true' }, a.icon),
                el('div', null,
                  el('div', { class: 'card-title' }, a.title),
                  el('div', { class: 'card-meta' },
                    el('span', { class: 'pill' }, a.categoryLabel),
                    a.tag && el('span', { class: 'pill' }, a.tag),
                    a.urgent && el('span', { class: 'pill urgent' }, 'Priority'),
                    isOpened && el('span', { class: 'pill done' }, 'Opened ✓')))),
              a.description && el('p', { class: 'card-desc' }, a.description)),
            el('div', { class: 'card-actions' },
              ctaNode,
              copyBtn,
              el('button', {
                type: 'button',
                class: 'btn-quiet',
                onclick: () => spitAction(a.id),
              }, 'Spit back')));
        })));
    }
  }

  // Controls
  modeBtn.addEventListener('click', () => {
    listMode = !listMode;
    if (listMode) unmountPond();
    draw();
  });
  colorBtn.addEventListener('click', () => {
    colorIdx = (colorIdx + 1) % EMBED_HIPPO_COLORS.length;
    hippoColor = EMBED_HIPPO_COLORS[colorIdx];
    draw();
  });
  muteBtn.addEventListener('click', () => {
    muted = !muted;
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.textContent = muted ? '🔇' : '🔊';
    pond?.setMuted(muted);
  });
  stirBtn.addEventListener('click', () => pond?.stir());
  spitAllBtn.addEventListener('click', spitAll);
  traySpitBtn.addEventListener('click', spitAll);

  buildKey(categories);
  draw();

  return {
    update(nextConfig) {
      config = nextConfig;
      actions = resolveActions(config);
      categories = resolveCategories(config);
      maxCollected = config.maxCollected ?? 10;
      if (config.hippoColor) hippoColor = config.hippoColor;
      const validIds = new Set(actions.map((a) => a.id));
      collected = collected.filter((id) => validIds.has(id));
      if (filterCat && !categories.some((c) => c.id === filterCat)) filterCat = null;
      buildKey(categories);
      draw();
    },
    spitAll,
    stir: () => pond?.stir(),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unmountPond();
      wrap.remove();
    },
  };
}
