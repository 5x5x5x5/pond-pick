import {
  createLocalTransport,
  createRemoteTransport,
  FINISH_LABELS,
  getPreset,
  HIPPO_COLORS,
  type CategoryDef,
  type ClaimFieldDef,
  type ClaimFieldValues,
  type ClaimView,
  type HeldItemView,
  type ItemView,
  type LocalTransport,
  type PlayerView,
  type PondTransport,
} from '@pond-pick/core';
import type { MarbleVisual, Pond3DHandle, PondHover, PondSceneState, Tier } from '@pond-pick/3d';
import { $, copyButton, fmtLeft, getDeviceId, h, protectFragmentLinks, rememberBowl, render, say } from './dom';

protectFragmentLinks();

const MAX_POND_MARBLES = 48;
const hash = location.hash.slice(1);

let transport: PondTransport | null = null;
let localTransport: LocalTransport | null = null;
let view: PlayerView | null = null;
let openItemId: string | null = null;
let editingClaimId: string | null = null;
let listMode = false;
let filterCat: string | null = null;
let editingProfile = false;
let pond: Pond3DHandle | null = null;
let pondFailed = false;
let mounting = false;
let lastTier: Tier = 'high';
const pending = new Map<string, HeldItemView>();

// ---- Color swatch picker ----
function buildSwatches(container: HTMLElement, current: string, onPick: (hex: string) => void) {
  const custom = h('input', { type: 'color', value: current, 'aria-label': 'Custom hippo color', class: 'swatch-custom' });
  const paint = (selected: string) => {
    container.replaceChildren(
      ...HIPPO_COLORS.map(([hex, name]) => h('button', {
        type: 'button',
        class: `color-dot${selected.toLowerCase() === hex ? ' active' : ''}`,
        style: `background:${hex}`,
        'aria-label': name,
        'aria-pressed': String(selected.toLowerCase() === hex),
        title: name,
        onclick: () => (onPick(hex), paint(hex)),
      })),
      custom,
    );
  };
  custom.addEventListener('input', () => (onPick(custom.value), paint(custom.value)));
  paint(current);
}

const joinColorIn = $<HTMLInputElement>('join-color');
buildSwatches($('join-swatches'), joinColorIn.value, (hex) => (joinColorIn.value = hex));

// ---- Bridge @pond-pick/core PlayerView -> @pond-pick/3d PondSceneState ----
function toMarbleVisual(m: ItemView): MarbleVisual {
  return {
    id: m.id,
    label: m.label,
    icon: m.icon,
    color: m.color,
    finish: m.finish,
    tag: m.tag,
    subtitle: m.description ? `${m.categoryLabel} — ${m.description}` : m.categoryLabel,
    category: m.categoryId,
    size: m.size,
    urgent: m.urgent,
  };
}

function toSceneState(v: PlayerView, visiblePool: ItemView[]): PondSceneState {
  const held = [
    ...(v.me?.held ?? []),
    ...[...pending.values()].filter((p) => !v.me?.held.some((x) => x.id === p.id)),
  ];
  return {
    marbles: visiblePool.map(toMarbleVisual),
    held: held.map(toMarbleVisual),
    me: v.me ? { color: v.me.color, heldCount: held.length } : undefined,
    others: v.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      online: p.online,
      priority: p.claimedCount * 1000 + Math.floor(p.lastSeen / 10_000),
    })),
    lunges: v.lunges.map((l) => ({
      actorId: l.playerId,
      angle: l.angle,
      time: l.time,
      caught: l.caught,
    })),
  };
}

// ---- Tutorial modal ----
const TUT_KEY = 'pond-pick:tutorial-seen';
function showTutorial(v: PlayerView) {
  const mins = Math.max(1, Math.round(v.config.rules.holdSeconds / 60));
  const steps = [
    {
      title: 'Every marble is an item to claim',
      body: [
        h('p', null, 'Colors and glass finishes show each category. Hover over any marble to peek at its details, or open the Marble Key in the top-left corner.'),
        h('ul', { class: 'keyrow' },
          ...v.config.categories.slice(0, 6).map((c) => h('li', null,
            h('span', { class: `dot ${c.finish}`, style: `--c:${c.color}`, 'aria-hidden': 'true' }),
            `${c.icon} ${c.label}`))),
      ],
    },
    {
      title: 'Aim, then lunge',
      body: [
        h('p', null, 'Drag left or right on the bowl to aim your hippo, then release to lunge. On a keyboard, use Left/Right arrows + Space, and S to stir.'),
        h('p', null, 'Prefer a clean list? Tap "Just show me the list" above the bowl anytime.'),
      ],
    },
    {
      title: 'Catch freely, confirm in your tray',
      body: [
        h('p', null, `Catching reserves a marble in your tray for ${mins} minute${mins === 1 ? '' : 's'} (up to ${v.config.rules.maxHeldPerPlayer} at a time) so you can inspect it before committing.`),
        h('p', null, 'Fill in any required details and tap Confirm to lock your pick, or Spit back anything you don’t want so others can grab it.'),
      ],
    },
  ];
  let idx = 0;
  const title = h('h2', { id: 'tut-h', style: 'border:0;padding:0;margin-top:0' });
  const body = h('div');
  const count = h('p', { class: 'muted small' });
  const back = h('button', { type: 'button', class: 'secondary' }, 'Back');
  const next = h('button', { type: 'button' });
  const skip = h('button', { type: 'button', class: 'quiet' }, 'Skip');
  const dlg = h('dialog', { class: 'tutorial', 'aria-labelledby': 'tut-h' },
    count, title, body, h('div', { class: 'tut-nav' }, skip, back, next));
  const paint = () => {
    count.textContent = `Step ${idx + 1} of ${steps.length}`;
    title.textContent = steps[idx].title;
    body.replaceChildren(...steps[idx].body);
    back.hidden = idx === 0;
    skip.hidden = idx === steps.length - 1;
    next.textContent = idx === steps.length - 1 ? 'Start playing' : 'Next';
  };
  back.addEventListener('click', () => (idx--, paint()));
  next.addEventListener('click', () => (idx === steps.length - 1 ? dlg.close() : (idx++, paint())));
  skip.addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', () => {
    try { localStorage.setItem(TUT_KEY, '1'); } catch {}
    dlg.remove();
  });
  paint();
  document.body.appendChild(dlg);
  dlg.showModal();
  next.focus();
}

// ---- Dynamic Marble Key HUD ----
function buildMarbleKey(categories: CategoryDef[], closeTarget: HTMLElement): HTMLElement {
  const first = categories[0];
  const btn = h('button', {
    type: 'button',
    class: 'hud-btn',
    'aria-expanded': 'false',
    'aria-controls': 'hud-key-panel',
  },
  h('span', { class: `dot ${first?.finish ?? 'clear'}`, style: `--c:${first?.color ?? '#5b8fa3'}`, 'aria-hidden': 'true' }),
  h('span', null, 'Marble key ▾'));
  const closeBtn = h('button', { type: 'button', class: 'hud-close', 'aria-label': 'Close marble key' }, '×');
  const panel = h('div', { id: 'hud-key-panel', class: 'hud-key-panel', hidden: true, role: 'region', 'aria-label': 'Marble key' },
    h('div', { class: 'hud-key-head' }, h('strong', null, 'What the marbles mean'), closeBtn),
    h('ul', { class: 'keyrow', style: 'flex-direction:column;gap:.4rem' },
      ...categories.map((c) => h('li', null,
        h('span', { class: `dot ${c.finish}`, style: `--c:${c.color}`, 'aria-hidden': 'true' }),
        h('span', null, h('strong', null, `${c.icon} ${c.label}`), ` · ${FINISH_LABELS[c.finish]}`)))),
    h('ul', { class: 'keyrow', style: 'margin-top:.55rem;padding-top:.45rem;border-top:1px solid var(--line)' },
      h('li', null, h('span', { class: 'dot small', style: '--c:#888', 'aria-hidden': 'true' }), 'Small: quick / minor item'),
      h('li', null, h('span', { class: 'dot glow', style: '--c:#d98e54', 'aria-hidden': 'true' }), 'Glowing: urgent / needed soon')),
    h('p', { class: 'muted small', style: 'margin-top:.5rem' }, 'Drag to aim & release to lunge (or arrows + Space, S to stir).'));

  const setOpen = (open: boolean) => {
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  };
  btn.addEventListener('click', () => setOpen(panel.hidden));
  closeBtn.addEventListener('click', () => (setOpen(false), btn.focus()));
  closeTarget.addEventListener('pointerdown', () => { if (!panel.hidden) setOpen(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { setOpen(false); btn.focus(); }
  });
  return h('div', null, btn, panel);
}

// ---- Dynamic Claim Field inputs ----
function renderClaimFieldInputs(defs: ClaimFieldDef[], values: ClaimFieldValues = {}): HTMLElement[] {
  return defs.map((def) => {
    const val = values[def.id];
    if (def.type === 'checkbox') {
      return h('label', { class: 'choice' },
        h('input', { type: 'checkbox', name: `f_${def.id}`, checked: Boolean(val), required: Boolean(def.required) }),
        h('span', null, def.label, def.required ? ' *' : ''));
    }
    if (def.type === 'select') {
      const sel = h('select', { name: `f_${def.id}`, required: Boolean(def.required) },
        h('option', { value: '' }, 'Choose one…'),
        ...(def.options ?? []).map((o) => h('option', { value: o, selected: val === o }, o)));
      return h('label', null, def.label, def.required ? ' *' : '', sel);
    }
    if (def.type === 'textarea') {
      const ta = h('textarea', { name: `f_${def.id}`, placeholder: def.placeholder ?? '', required: Boolean(def.required) });
      ta.value = typeof val === 'string' ? val : '';
      return h('label', null, def.label, def.required ? ' *' : '', ta);
    }
    const inp = h('input', {
      type: def.type === 'date' ? 'date' : 'text',
      name: `f_${def.id}`,
      value: typeof val === 'string' ? val : '',
      placeholder: def.placeholder ?? '',
      required: Boolean(def.required),
      maxlength: 250,
    });
    return h('label', null, def.label, def.required ? ' *' : '', inp);
  });
}

function readClaimFieldValues(form: HTMLFormElement, defs: ClaimFieldDef[]): ClaimFieldValues {
  const out: ClaimFieldValues = {};
  for (const def of defs) {
    const el = form.elements.namedItem(`f_${def.id}`) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
    if (!el) continue;
    if (def.type === 'checkbox') out[def.id] = (el as HTMLInputElement).checked;
    else out[def.id] = el.value.trim();
  }
  return out;
}

// ---- Actions ----
async function doCatch(itemId: string, angle = 0): Promise<boolean> {
  if (!transport || !view) return false;
  const item = view.items.find((x) => x.id === itemId);
  if (!item) return false;
  pending.set(itemId, { ...item, heldUntil: Date.now() + view.config.rules.holdSeconds * 1000 });
  openItemId = itemId;
  draw();
  say(`Caught "${item.label}"! Open your tray below to confirm or spit it back.`);
  const res = await transport.catchItem(itemId, angle).catch(() => null);
  if (!res?.ok) {
    pending.delete(itemId);
    if (openItemId === itemId) openItemId = null;
    say(`Could not catch "${item.label}". ${res?.message ?? 'Connection error — try again.'}`);
    draw();
    return false;
  }
  pending.delete(itemId);
  await transport.refresh();
  return true;
}

// ---- Hover tooltip ----
let lastHoverId: string | null = null;
function renderHover(info: PondHover | null) {
  const tip = $('pond-hover');
  if (!info) {
    tip.hidden = true;
    lastHoverId = null;
    return;
  }
  const m = info.marble;
  const key = `${m.id}:${info.held}`;
  if (key !== lastHoverId) {
    lastHoverId = key;
    const item = view?.items.find((x) => x.id === m.id) ?? view?.me?.held.find((x) => x.id === m.id);
    const children: Node[] = [
      h('div', { class: 'hud-hover-type' },
        item?.categoryLabel ?? '',
        info.held && h('span', { class: 'hud-hover-badge' }, 'In your tray'),
        m.size === 'small' && h('span', { class: 'hud-hover-badge' }, 'Quick'),
        m.urgent && h('span', { class: 'hud-hover-badge' }, 'Urgent')),
      h('div', { class: 'hud-hover-name' }, `${m.icon} ${m.label}${m.tag ? ` · ${m.tag}` : ''}`),
    ];
    if (item?.description) children.push(h('div', { class: 'hud-hover-desc' }, item.description));
    tip.replaceChildren(...children);
  }
  tip.hidden = false;
  const stage = $('pond');
  const pad = 8;
  const w = tip.offsetWidth;
  const th = tip.offsetHeight;
  const left = Math.max(pad, Math.min(stage.clientWidth - w - pad, info.x - w / 2));
  const above = info.y - info.rPx - th - 10;
  const top = above >= pad ? above : Math.min(stage.clientHeight - th - pad, info.y + info.rPx + 10);
  tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

// ---- 3D Pond lifecycle ----
async function mountPondIfWanted() {
  if (listMode || pondFailed || pond || mounting || !view?.me || view.items.length === 0) return;
  mounting = true;
  try {
    const { mountPond3D } = await import('@pond-pick/3d');
    pond = mountPond3D($('pond-canvas'), {
      onCatch: doCatch,
      onMiss: (angle) => void transport?.lunge(angle).catch(() => {}),
      onTier: (t: Tier) => {
        lastTier = t;
        $<HTMLSelectElement>('tier').value = t;
      },
      onHover: renderHover,
      visitors: view.config.rules.visitors,
      lungeCooldownMs: view.config.rules.lungeCooldownMs,
      isPausedForAutoTier: () => Boolean(document.querySelector('dialog.tutorial')),
    });
    pond.setCalm($<HTMLInputElement>('calm').checked);
    pond.setMuted($<HTMLInputElement>('mute').checked);
    draw();
  } catch {
    pondFailed = true;
    pond = null;
  }
  mounting = false;
  draw();
}

const unmountPond = () => {
  pond?.destroy();
  pond = null;
  renderHover(null);
};

// ---- Main render ----
function draw() {
  const v = view;
  if (!v) return;

  document.title = `${v.config.title} — Pond Pick`;
  $('title').textContent = v.config.title;
  $('subtitle').textContent = v.config.subtitle ?? '';

  rememberBowl({
    id: v.bowlId,
    title: v.config.title,
    mode: transport?.mode ?? 'local',
    role: 'player',
    path: `/play#${hash}`,
    playerName: v.me?.name,
  });

  // Local Pass-and-Play + Host shortcut bar
  if (localTransport) {
    $('nav-links').replaceChildren(
      h('a', { href: `/host#local:${localTransport.bowlId}` }, 'Host dashboard'),
      h('a', { href: '/create' }, 'Build a bowl'),
    );
    const players = localTransport.listLocalPlayers();
    const curDev = localTransport.getDevice();
    $('passplay').hidden = false;
    render($('passplay'), [players, curDev], () => [
      h('div', null,
        h('strong', null, 'Local Playground & Pass-and-Play'),
        h('span', { class: 'muted small', style: 'display:block' },
          'Open this URL in a second tab for live multi-tab racing, or switch players right here:')),
      h('div', { class: 'actions', style: 'margin-top:0' },
        ...players.map((p) => h('button', {
          type: 'button',
          class: `chip${p.device === curDev ? ' active' : ''}`,
          onclick: () => {
            openItemId = null;
            localTransport!.setDevice(p.device);
            say(`Switched to ${p.name}.`);
          },
        }, h('span', { class: 'dot small', style: `--c:${p.color}`, 'aria-hidden': 'true' }), p.name)),
        h('button', {
          type: 'button',
          class: 'chip',
          onclick: () => {
            openItemId = null;
            localTransport!.switchToNewPlayer();
            say('Add another player to pass the device!');
          },
        }, '+ Add / switch player')),
    ]);
  }

  render($('instructions-banner'), [v.config.instructions], () =>
    v.config.instructions
      ? [h('div', { class: 'banner' }, h('strong', null, 'How this bowl works'), v.config.instructions)]
      : []);

  // Join goal radios
  const goals = v.config.rules.goalOptions ?? [];
  const goalFs = $('goal-fieldset');
  goalFs.hidden = goals.length === 0;
  if (goals.length > 0) {
    render(goalFs, [goals, v.config.rules.goalUnit], () => [
      h('legend', null, `Personal goal (soft target, in ${v.config.rules.goalUnit ?? 'items'})`),
      ...goals.map((n, i) => h('label', { class: 'choice' },
        h('input', { type: 'radio', name: 'goal', value: String(n), checked: i === 0 }),
        h('span', null, `${n} ${v.config.rules.goalUnit ?? 'items'}`))),
    ]);
  }

  $('join').hidden = Boolean(v.me);
  $('game').hidden = !v.me;
  if (!v.me) return;

  if (!localStorage.getItem(TUT_KEY) && !document.querySelector('dialog.tutorial')) {
    showTutorial(v);
  }

  // Profile editor
  $('profile-panel').hidden = !editingProfile;
  if (editingProfile) {
    render($('profile-panel'), [editingProfile, v.me.name, v.me.color, v.me.goal], () => {
      let pickedColor = v.me!.color;
      const sw = h('div', { class: 'swatch-picker' });
      buildSwatches(sw, pickedColor, (hex) => (pickedColor = hex));
      const nameIn = h('input', { type: 'text', value: v.me!.name, required: true, maxlength: 40 });
      const form = h('form', { class: 'card' },
        h('h3', { style: 'margin-top:0' }, 'Edit your hippo'),
        h('label', null, 'Name', nameIn),
        h('fieldset', null, h('legend', null, 'Hippo color'), sw),
        h('div', { class: 'actions' },
          h('button', { type: 'submit' }, 'Save'),
          h('button', { type: 'button', class: 'secondary', onclick: () => ((editingProfile = false), draw()) }, 'Cancel')));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const r = await transport!.join({ name: nameIn.value.trim(), color: pickedColor, goal: v.me!.goal, contact: v.me!.contact });
        if (r.ok) {
          editingProfile = false;
          say('Updated your hippo.');
          await transport!.refresh();
        }
      });
      return form;
    });
  }

  const pool = v.items.filter((m) => !pending.has(m.id));
  const counts = Object.fromEntries(v.config.categories.map((c) => [c.id, pool.filter((m) => m.categoryId === c.id).length]));

  // Category filter chips
  render($('filters'), [filterCat, counts, v.heldByOthers], () => {
    const chips: Node[] = [
      h('span', { class: 'muted small' }, 'Filter:'),
      h('button', {
        type: 'button',
        class: `chip${filterCat === null ? ' active' : ''}`,
        onclick: () => ((filterCat = null), draw()),
      }, `All (${pool.length})`),
    ];
    for (const c of v.config.categories) {
      if (!counts[c.id] && filterCat !== c.id) continue;
      chips.push(h('button', {
        type: 'button',
        class: `chip${filterCat === c.id ? ' active' : ''}`,
        onclick: () => ((filterCat = filterCat === c.id ? null : c.id), draw()),
      }, `${c.icon} ${c.label} (${counts[c.id]})`));
    }
    if (v.heldByOthers > 0) {
      chips.push(h('span', { class: 'tag' }, `👀 ${v.heldByOthers} being inspected`));
    }
    return chips;
  });

  const visible = filterCat ? pool.filter((m) => m.categoryId === filterCat) : pool;
  const bowlMarbles = visible.length <= MAX_POND_MARBLES
    ? visible
    : [...visible].sort((a, b) => Number(b.urgent) - Number(a.urgent)).slice(0, MAX_POND_MARBLES);
  const capped = visible.length > bowlMarbles.length;

  const useList = listMode || pondFailed || pool.length === 0;
  $('pond').hidden = useList;
  $('list').hidden = !useList;
  $('mode').textContent = listMode ? '← Back to the 3D bowl' : 'Just show me the list';
  $('mode').setAttribute('aria-pressed', String(listMode));
  $('mode').hidden = pondFailed || pool.length === 0;
  document.querySelectorAll<HTMLElement>('.pond-only').forEach((el) => (el.hidden = useList));
  $('pond-note').textContent = pondFailed ? 'WebGL 2 is unavailable on this browser, so showing the accessible list view.' : '';

  // Dynamic Marble Key (rebuild only if categories change)
  render($('key'), v.config.categories, () => buildMarbleKey(v.config.categories, $('pond-canvas')));

  // HUD bottom-left info pills
  render($('pond-hud-info'), [filterCat, capped, bowlMarbles.length, visible.length, v.heldByOthers], () => {
    const items: Node[] = [];
    if (filterCat) {
      const cat = v.config.categories.find((c) => c.id === filterCat);
      items.push(h('button', {
        type: 'button',
        class: 'hud-pill hud-pill-btn',
        onclick: () => ((filterCat = null), draw()),
      }, visible.length === 0 ? `No ${cat?.label ?? 'items'} left · Show all` : `${cat?.icon ?? ''} ${cat?.label ?? ''} (${visible.length}) ×`));
    }
    if (capped) {
      items.push(h('button', {
        type: 'button',
        class: 'hud-pill hud-pill-btn',
        onclick: () => { listMode = true; unmountPond(); draw(); },
      }, `${bowlMarbles.length} of ${visible.length} in bowl`));
    }
    if (v.heldByOthers > 0) {
      items.push(h('span', { class: 'hud-pill' }, `👀 ${v.heldByOthers} held`));
    }
    if (!items.length) {
      items.push(h('span', { class: 'hud-pill hud-hint' }, 'Drag to aim · release to lunge'));
    }
    return items;
  });

  if (useList) {
    if (pool.length === 0) unmountPond();
    render($('list'), [visible, v.heldByOthers, filterCat], () => {
      if (!visible.length) {
        if (filterCat) {
          return h('div', { class: 'card' },
            h('p', null, 'No marbles left in this category.'),
            h('button', { type: 'button', class: 'secondary', onclick: () => ((filterCat = null), draw()) }, 'Show all categories'));
        }
        if (v.heldByOthers > 0) {
          return h('div', { class: 'card hero-card' },
            h('p', null, h('strong', null, `Other players are inspecting ${v.heldByOthers} marble${v.heldByOthers === 1 ? '' : 's'} right now!`)),
            h('p', { class: 'muted small' }, 'Anything they spit back or let expire pops straight back into the bowl automatically.'));
        }
        return h('div', { class: 'card' },
          h('p', null, h('strong', null, 'Every marble in this bowl has been claimed!')),
          h('p', { class: 'muted small' }, 'Check back if someone cancels or the host adds more items.'));
      }
      const sections: Node[] = [];
      for (const cat of v.config.categories) {
        const items = visible.filter((m) => m.categoryId === cat.id);
        if (!items.length) continue;
        sections.push(h('section', { class: 'card' },
          h('h3', { style: 'margin-top:0' }, `${cat.icon} ${cat.label}`),
          h('ul', { class: 'plain' },
            ...items.map((m) => h('li', { class: 'item-row' },
              h('span', { class: 'item-icon', 'aria-hidden': 'true' }, m.icon),
              h('div', { class: 'what' },
                h('strong', null, m.label),
                m.description && h('span', { class: 'muted small' }, m.description),
                h('div', { class: 'tags' },
                  m.tag && h('span', { class: 'tag' }, m.tag),
                  m.size === 'small' && h('span', { class: 'tag' }, 'Quick'),
                  m.urgent && h('span', { class: 'tag urgent' }, 'Urgent'))),
              h('button', {
                type: 'button',
                onclick: async () => {
                  const ok = await doCatch(m.id);
                  if (ok) $('tray-sec').scrollIntoView({ behavior: 'smooth' });
                },
              }, 'Catch'))))));
      }
      return sections;
    });
  } else if (pond) {
    pond.setState(toSceneState(v, bowlMarbles));
  } else {
    void mountPondIfWanted();
  }

  // Held tray & Spit-all HUD button
  const held: HeldItemView[] = [
    ...v.me.held,
    ...[...pending.values()].filter((p) => !v.me!.held.some((x) => x.id === p.id)),
  ];
  const spitAllBtn = $<HTMLButtonElement>('hud-spit-all');
  spitAllBtn.hidden = held.length === 0;
  if (held.length > 0) {
    spitAllBtn.textContent = held.length === 1 ? 'Spit back (1)' : `Spit all (${held.length})`;
  }

  render($('tray-bar'), held.map((m) => [m.id, m.heldUntil]), () => {
    if (!held.length) return [];
    const soonest = Math.min(...held.map((m) => m.heldUntil));
    const names = held.slice(0, 2).map((m) => m.label).join(', ') + (held.length > 2 ? ` +${held.length - 2} more` : '');
    return [h('div', { class: 'tray-bar' },
      h('div', null,
        h('strong', null, `In your tray: ${names}`),
        h('span', { class: 'muted small' }, 'Held — ', h('span', { 'data-until': soonest }, fmtLeft(soonest - Date.now())))),
      h('button', {
        type: 'button',
        class: 'warm',
        onclick: () => {
          if (!openItemId || !held.some((x) => x.id === openItemId)) openItemId = held[0].id;
          draw();
          $('tray-sec').scrollIntoView({ behavior: 'smooth' });
        },
      }, held.length === 1 ? 'Confirm & keep ↓' : `Review tray (${held.length}) ↓`))];
  });

  // Tray cards
  render($('tray'), [held.map((m) => [m.id, m.heldUntil]), openItemId, v.me.claims.length, v.me.goal], () => {
    if (!held.length) {
      return h('p', { class: 'muted' }, 'Catch a marble from the bowl to inspect it here before confirming.');
    }
    const overGoal = v.me!.goal !== undefined && v.me!.claims.length >= v.me!.goal;
    return held.map((m) => {
      const isOpen = openItemId === m.id || held.length === 1;
      const msgBox = h('div', { class: 'msg', role: 'alert' });
      const card = h('div', { class: 'card' },
        h('div', { class: 'item-row', style: 'padding:0;border:0' },
          h('span', { class: 'item-icon', 'aria-hidden': 'true' }, m.icon),
          h('div', { class: 'what' },
            h('strong', null, m.label, m.tag ? ` · ${m.tag}` : ''),
            h('span', { class: 'muted small' },
              `${m.categoryLabel} · `,
              h('span', { 'data-until': m.heldUntil }, fmtLeft(m.heldUntil - Date.now()))),
            m.description && h('span', { class: 'small' }, m.description)),
          h('div', { class: 'actions', style: 'margin-top:0' },
            !isOpen && h('button', {
              type: 'button',
              onclick: () => ((openItemId = m.id), draw()),
            }, 'Open'),
            h('button', {
              type: 'button',
              class: 'quiet',
              onclick: async () => {
                pending.delete(m.id);
                if (openItemId === m.id) openItemId = null;
                await transport!.spit(m.id);
                say(`Spat "${m.label}" back into the bowl.`);
              },
            }, 'Spit back'))));

      if (isOpen) {
        const form = h('form', { style: 'margin-top:.85rem;padding-top:.85rem;border-top:1px solid var(--line)' });
        if (overGoal) {
          form.append(h('div', { class: 'banner warn-banner' },
            h('strong', null, 'Friendly heads-up'),
            `You set a goal of ${v.me!.goal} ${v.config.rules.goalUnit ?? 'items'} and already confirmed ${v.me!.claims.length}. You’re welcome to claim more if you’d like!`));
        }
        form.append(...renderClaimFieldInputs(m.claimFields));
        const submitBtn = h('button', { type: 'submit' }, 'Confirm & keep');
        form.append(msgBox, h('div', { class: 'actions' }, submitBtn));
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          submitBtn.disabled = true;
          msgBox.textContent = '';
          const vals = readClaimFieldValues(form, m.claimFields);
          const res = await transport!.confirmClaim(m.id, vals).catch(() => null);
          submitBtn.disabled = false;
          if (!res?.ok) {
            msgBox.textContent = res?.message ?? 'Could not confirm right now. Try again.';
            return;
          }
          openItemId = null;
          say(`Confirmed "${m.label}"!`);
          $('claims-sec').scrollIntoView({ behavior: 'smooth' });
        });
        card.append(form);
      }
      return card;
    });
  });

  // Confirmed claims
  render($('claims'), [v.me.claims, editingClaimId], () => {
    if (!v.me!.claims.length) return h('p', { class: 'muted' }, 'You haven’t confirmed any picks yet.');
    return v.me!.claims.map((c: ClaimView) => {
      const isEditing = editingClaimId === c.id;
      const entries = c.item.claimFields
        .map((def) => {
          const val = c.fields[def.id];
          if (val === undefined || val === '' || val === false) return null;
          return `${def.label}: ${val === true ? 'Yes' : val}`;
        })
        .filter(Boolean) as string[];

      const card = h('div', { class: 'card' },
        h('div', { class: 'item-row', style: 'padding:0;border:0' },
          h('span', { class: 'item-icon', 'aria-hidden': 'true' }, c.item.icon),
          h('div', { class: 'what' },
            h('strong', null, c.item.label, c.item.tag ? ` · ${c.item.tag}` : ''),
            h('div', { class: 'tags' },
              h('span', { class: 'tag' }, c.item.categoryLabel),
              c.status === 'completed' && h('span', { class: 'tag done' }, '✓ Completed')),
            ...entries.map((line) => h('span', { class: 'small' }, line)))));

      if (isEditing && c.status === 'claimed') {
        const msg = h('div', { class: 'msg', role: 'alert' });
        const form = h('form', { style: 'margin-top:.8rem;padding-top:.8rem;border-top:1px solid var(--line)' },
          ...renderClaimFieldInputs(c.item.claimFields, c.fields),
          msg,
          h('div', { class: 'actions' },
            h('button', { type: 'submit' }, 'Save changes'),
            h('button', { type: 'button', class: 'secondary', onclick: () => ((editingClaimId = null), draw()) }, 'Cancel')));
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const res = await transport!.editClaim(c.item.id, readClaimFieldValues(form, c.item.claimFields)).catch(() => null);
          if (!res?.ok) return void (msg.textContent = res?.message ?? 'Could not save.');
          editingClaimId = null;
          say(`Updated "${c.item.label}".`);
        });
        card.append(form);
      } else {
        card.append(h('div', { class: 'actions' },
          c.status === 'claimed' && h('button', {
            type: 'button',
            class: 'secondary',
            onclick: async () => {
              const r = await transport!.markCompleted(c.item.id);
              if (r.ok) say(`Marked "${c.item.label}" completed!`);
            },
          }, 'Mark completed'),
          c.status === 'claimed' && v.config.rules.allowEditClaim && c.item.claimFields.length > 0 && h('button', {
            type: 'button',
            class: 'quiet',
            onclick: () => ((editingClaimId = c.id), draw()),
          }, 'Edit details'),
          c.status === 'claimed' && v.config.rules.allowCancel && h('button', {
            type: 'button',
            class: 'quiet',
            onclick: async () => {
              if (!confirm(`Return "${c.item.label}" back to the bowl?`)) return;
              const r = await transport!.cancelClaim(c.item.id);
              if (r.ok) say(`Returned "${c.item.label}" to the bowl.`);
            },
          }, 'Cancel & return')));
      }
      return card;
    });
  });

  // Coming back later
  const personalUrl = v.me.link ? location.origin + v.me.link : '';
  render($('return-box'), [personalUrl, v.me.code, transport?.mode], () => {
    if (transport?.mode === 'local') {
      return h('div', { class: 'card' },
        h('p', { class: 'small' }, 'This bowl is saved locally in your browser. Open ', h('a', { href: `/host#local:${v.bowlId}` }, 'the Host Dashboard'), ' to add/remove items or export claims, or open this exact URL in a second tab to test live multi-tab sync!'));
    }
    return h('div', { class: 'card' },
      h('p', { class: 'muted small' }, 'Same browser? Just reopen the shared link. Switching devices? Use your 3-word come-back phrase or copy your personal link.'),
      v.me!.code && h('div', { class: 'phrase-box' },
        h('div', null,
          h('span', { class: 'muted small', style: 'display:block' }, 'Your 3-word come-back phrase'),
          h('span', { class: 'phrase-code' }, v.me!.code)),
        copyButton(v.me!.code, 'Copy phrase')),
      personalUrl && h('div', { class: 'actions' }, copyButton(personalUrl, 'Copy personal link')));
  });

  // Other players
  render($('others'), v.players.map((p) => [p.id, p.name, p.online, p.claims]), () => {
    if (!v.players.length) return h('p', { class: 'muted' }, 'No other players have joined yet.');
    return h('div', { class: 'card' },
      h('ul', { class: 'plain' },
        ...v.players.map((p) => h('li', { class: 'item-row' },
          h('span', { class: 'dot', style: `--c:${p.color}`, 'aria-hidden': 'true' }),
          h('div', { class: 'what' },
            h('strong', null, p.name, p.online ? ' · online' : ''),
            h('span', { class: 'muted small' },
              p.claims.length
                ? p.claims.map((c) => `${c.label}${c.tag ? ` (${c.tag})` : ''}${c.status === 'completed' ? ' ✓' : ''}`).join(' · ')
                : 'Exploring the bowl'))))));
  });
}

// ---- Controls wiring ----
$('mode').addEventListener('click', () => {
  listMode = !listMode;
  if (listMode) unmountPond();
  else if ($<HTMLSelectElement>('tier').value === 'list') $<HTMLSelectElement>('tier').value = lastTier;
  draw();
});
$('tier').addEventListener('change', (e) => {
  const val = (e.target as HTMLSelectElement).value;
  if (val === 'list') {
    listMode = true;
    unmountPond();
    draw();
  } else {
    lastTier = val as Tier;
    pond?.setTier(lastTier);
  }
});
$('calm').addEventListener('change', (e) => pond?.setCalm((e.target as HTMLInputElement).checked));
function setMuted(m: boolean) {
  $<HTMLInputElement>('mute').checked = m;
  const b = $('hud-mute');
  b.setAttribute('aria-pressed', String(m));
  b.textContent = m ? '🔇' : '🔊';
  pond?.setMuted(m);
}
$('mute').addEventListener('change', (e) => setMuted((e.target as HTMLInputElement).checked));
$('hud-mute').addEventListener('click', () => setMuted(!$<HTMLInputElement>('mute').checked));
$('howto').addEventListener('click', () => view && showTutorial(view));
$('hud-howto').addEventListener('click', () => view && showTutorial(view));
$('edit-profile').addEventListener('click', () => ((editingProfile = !editingProfile), draw()));
$('stir').addEventListener('click', () => {
  pond?.stir();
  const btn = $('stir');
  btn.classList.remove('spinning');
  void btn.offsetWidth;
  btn.classList.add('spinning');
});
$('hud-spit-all').addEventListener('click', async () => {
  if (!transport) return;
  const btn = $<HTMLButtonElement>('hud-spit-all');
  btn.disabled = true;
  pending.clear();
  openItemId = null;
  await transport.spitAll().catch(() => {});
  say('Spat all marbles back into the bowl.');
  btn.disabled = false;
});

$('join-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!transport) return;
  const form = e.target as HTMLFormElement;
  const f = new FormData(form);
  const btn = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const name = String(f.get('name') ?? '').trim();
  const goalRaw = f.get('goal');
  const goal = goalRaw ? Number(goalRaw) : undefined;
  btn.disabled = true;
  $('join-msg').textContent = '';
  const r = await transport.join({
    name,
    color: String(f.get('color') ?? '#5b8fa3'),
    goal,
    contact: String(f.get('contact') ?? '').trim() || undefined,
  }).catch(() => null);
  btn.disabled = false;
  if (!r?.ok) {
    $('join-msg').textContent = r?.message ?? 'Could not join right now. Please try again.';
    return;
  }
  form.reset();
  joinColorIn.value = '#5b8fa3';
  say(`Welcome, ${name}! Aim and lunge to catch a marble.`);
  await transport.refresh();
});

$('reclaim-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!transport) return;
  const form = e.target as HTMLFormElement;
  const f = new FormData(form);
  const code = String(f.get('code') ?? '').trim();
  const r = await transport.reclaim(code).catch(() => null);
  if (!r?.ok) {
    $('reclaim-msg').textContent = r?.message ?? 'Could not sign back in.';
    return;
  }
  form.reset();
  say('Welcome back! Your device is linked.');
  await transport.refresh();
});

// Live countdown ticker for held trays
setInterval(() => {
  const now = Date.now();
  for (const el of document.querySelectorAll<HTMLElement>('[data-until]')) {
    const until = Number(el.dataset.until);
    if (Number.isFinite(until)) el.textContent = fmtLeft(until - now);
  }
}, 1000);

// ---- Bootstrap transport from URL #fragment ----
function start() {
  if (!hash) {
    $('error').textContent = 'No bowl token in URL. Start from the home page or build a new bowl.';
    return;
  }
  if (hash.startsWith('local:')) {
    const localId = hash.slice('local:'.length) || 'potluck';
    const preset = getPreset(localId);
    try {
      localTransport = createLocalTransport({
        bowlId: localId,
        role: 'player',
        initialConfig: preset.config,
        initialItems: preset.items,
        deviceId: getDeviceId(),
      });
      transport = localTransport;
    } catch (e) {
      $('error').textContent = e instanceof Error ? e.message : 'Could not open local bowl.';
      return;
    }
  } else {
    transport = createRemoteTransport({
      token: hash,
      role: 'player',
      deviceId: getDeviceId(),
    });
  }

  transport.subscribe(
    (v) => {
      if (v.role !== 'player') {
        $('error').textContent = 'This looks like a host link. Opening the host dashboard instead…';
        location.href = `/host#${hash}`;
        return;
      }
      $('error').textContent = '';
      view = v;
      draw();
    },
    () => {
      $('error').textContent = 'This bowl link could not be loaded. Check the link with the person who shared it.';
    },
  );
}

start();
