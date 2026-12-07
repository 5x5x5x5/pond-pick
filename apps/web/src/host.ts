import {
  createLocalTransport,
  createRemoteTransport,
  getPreset,
  type HostView,
  type LocalTransport,
  type PondTransport,
} from '@pond-pick/core';
import { $, copyButton, getDeviceId, h, protectFragmentLinks, rememberBowl, render, say } from './dom';

protectFragmentLinks();

const hash = location.hash.slice(1);
let transport: PondTransport | null = null;
let localTransport: LocalTransport | null = null;
let view: HostView | null = null;

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv(v: HostView): string {
  const esc = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const rows = [['Item ID', 'Label', 'Category', 'Tag', 'State', 'Player', 'Claim Details']];
  for (const m of v.bowl.items) {
    if (m.state === 'removed') continue;
    const cat = v.bowl.config.categories.find((c) => c.id === m.categoryId)?.label ?? m.categoryId;
    const claim = v.bowl.claims.find((c) => c.itemId === m.id && c.status !== 'cancelled');
    const holderId = m.state === 'held' ? m.heldBy : claim?.playerId;
    const player = v.bowl.players.find((p) => p.id === holderId)?.name ?? '';
    const details = claim
      ? Object.entries(claim.fields).map(([k, val]) => `${k}: ${val}`).join('; ')
      : '';
    rows.push([m.id, m.label, cat, m.tag ?? '', m.state, player, details]);
  }
  return rows.map((r) => r.map(esc).join(',')).join('\n');
}

function draw() {
  const v = view;
  if (!v) return;

  $('host-app').hidden = false;
  document.title = `Host: ${v.bowl.config.title} — Pond Pick`;
  $('title').textContent = `Host: ${v.bowl.config.title}`;
  $('subtitle').textContent = v.bowl.config.subtitle ?? '';

  const playerPath = localTransport ? `/play#local:${localTransport.bowlId}` : v.links.player;
  const hostPath = localTransport ? `/host#local:${localTransport.bowlId}` : v.links.host;

  rememberBowl({
    id: v.bowlId,
    title: v.bowl.config.title,
    mode: transport?.mode ?? 'local',
    role: 'host',
    path: hostPath,
  });

  $('nav-links').replaceChildren(
    h('a', { href: playerPath }, 'Open 3D bowl'),
    h('a', { href: '/create' }, 'Build a bowl'),
  );

  // Stats
  render($('stats'), v.stats, () => [
    h('div', { class: 'stat-card' }, h('strong', null, String(v.stats.pool)), h('span', { class: 'muted small' }, 'In bowl')),
    h('div', { class: 'stat-card' }, h('strong', null, String(v.stats.held)), h('span', { class: 'muted small' }, 'Held in trays')),
    h('div', { class: 'stat-card' }, h('strong', null, String(v.stats.claimed)), h('span', { class: 'muted small' }, 'Claimed')),
    h('div', { class: 'stat-card' }, h('strong', null, String(v.stats.completed)), h('span', { class: 'muted small' }, 'Completed')),
    h('div', { class: 'stat-card' }, h('strong', null, String(v.stats.onlinePlayers)), h('span', { class: 'muted small' }, 'Online now')),
  ]);

  // Links & Export
  const fullPlayer = location.origin + playerPath;
  render($('links-box'), [fullPlayer, transport?.mode], () => [
    h('div', null,
      h('strong', null, 'Player link'),
      h('div', { class: 'url-box', style: 'margin:.3rem 0' }, fullPlayer)),
    h('div', { class: 'actions' },
      h('a', { class: 'btn', href: playerPath }, 'Open 3D bowl'),
      copyButton(fullPlayer, 'Copy player link'),
      h('button', {
        type: 'button',
        class: 'secondary',
        onclick: () => download(`${v.bowlId}-claims.csv`, exportCsv(v), 'text/csv'),
      }, 'Export CSV'),
      h('button', {
        type: 'button',
        class: 'quiet',
        onclick: () => download(`${v.bowlId}-snapshot.json`, JSON.stringify(v.bowl, null, 2), 'application/json'),
      }, 'Export JSON'),
      localTransport && h('button', {
        type: 'button',
        class: 'quiet',
        onclick: () => {
          if (!confirm('Reset this local bowl back to its original preset items?')) return;
          const p = getPreset(localTransport!.bowlId);
          localTransport!.resetBowl(p.config, p.items);
          say('Local bowl reset.');
        },
      }, 'Reset preset')),
  ]);

  // Category select for Quick Add
  render($('add-cat'), v.bowl.config.categories, () =>
    v.bowl.config.categories.map((c) => h('option', { value: c.id }, `${c.icon} ${c.label}`)));

  // Items table
  const activeItems = v.bowl.items.filter((m) => m.state !== 'removed');
  render($('items-table'), [activeItems, v.bowl.claims, v.bowl.players], () => {
    if (!activeItems.length) return h('p', { class: 'muted' }, 'No marbles in this bowl yet.');
    return h('table', null,
      h('thead', null, h('tr', null,
        h('th', null, 'Marble'),
        h('th', null, 'Status'),
        h('th', null, 'Player & details'),
        h('th', null, 'Actions'))),
      h('tbody', null,
        ...activeItems.map((m) => {
          const cat = v.bowl.config.categories.find((c) => c.id === m.categoryId);
          const claim = v.bowl.claims.find((c) => c.itemId === m.id && c.status !== 'cancelled');
          const ownerId = m.state === 'held' ? m.heldBy : claim?.playerId;
          const player = v.bowl.players.find((p) => p.id === ownerId);
          const detailText = claim
            ? Object.entries(claim.fields).filter(([, val]) => val !== '' && val !== false).map(([k, val]) => `${k}: ${val === true ? 'Yes' : val}`).join(' · ')
            : '';
          return h('tr', null,
            h('td', null,
              h('strong', null, `${m.icon ?? cat?.icon ?? '✨'} ${m.label}`),
              m.tag && h('span', { class: 'tag', style: 'margin-left:.35rem' }, m.tag),
              m.urgent && h('span', { class: 'tag urgent', style: 'margin-left:.35rem' }, 'Urgent'),
              h('div', { class: 'muted small' }, cat?.label ?? m.categoryId)),
            h('td', null, h('span', { class: `tag${m.state === 'completed' ? ' done' : ''}` }, m.state)),
            h('td', null,
              player ? h('strong', null, player.name) : h('span', { class: 'muted' }, '—'),
              detailText && h('div', { class: 'small muted' }, detailText)),
            h('td', null, h('div', { class: 'actions', style: 'margin-top:0' },
              m.state === 'pool' && h('button', {
                type: 'button',
                class: 'quiet',
                onclick: () => void transport!.hostOp({ op: 'toggle-urgent', itemId: m.id }),
              }, m.urgent ? 'Clear urgent' : 'Mark urgent'),
              m.state === 'claimed' && h('button', {
                type: 'button',
                class: 'secondary',
                onclick: () => void transport!.hostOp({ op: 'mark-completed', itemId: m.id }),
              }, 'Complete'),
              m.state === 'completed' && h('button', {
                type: 'button',
                class: 'quiet',
                onclick: () => void transport!.hostOp({ op: 'reopen-claim', itemId: m.id }),
              }, 'Reopen'),
              (m.state === 'claimed' || m.state === 'completed') && h('button', {
                type: 'button',
                class: 'quiet',
                onclick: () => void transport!.hostOp({ op: 'cancel-claim', itemId: m.id }),
              }, 'Return to bowl'),
              (m.state === 'pool' || m.state === 'held') && h('button', {
                type: 'button',
                class: 'quiet',
                onclick: () => void transport!.hostOp({ op: 'remove-item', itemId: m.id }),
              }, 'Remove'))));
        })));
  });

  // Players
  $('player-count').textContent = String(v.bowl.players.length);
  render($('players-box'), [v.bowl.players, v.playerLinks], () => {
    if (!v.bowl.players.length) return h('p', { class: 'muted' }, 'No players have joined yet.');
    return h('table', null,
      h('thead', null, h('tr', null,
        h('th', null, 'Player'),
        h('th', null, 'Contact'),
        h('th', null, 'Personal link'))),
      h('tbody', null,
        ...v.bowl.players.map((p) => {
          const link = v.playerLinks[p.id] ? location.origin + v.playerLinks[p.id] : '';
          return h('tr', null,
            h('td', null, h('span', { class: 'dot small', style: `--c:${p.color};margin-right:.45rem` }), h('strong', null, p.name)),
            h('td', null, p.contact ?? h('span', { class: 'muted' }, '—')),
            h('td', null, link && !localTransport ? copyButton(link, 'Copy link', 'quiet') : h('span', { class: 'muted small' }, 'Local')));
        })));
  });

  // Events
  render($('events-box'), v.events.slice(0, 30), () => {
    if (!v.events.length) return h('p', { class: 'muted' }, 'No events recorded yet.');
    return h('ul', { class: 'plain' },
      ...v.events.slice(0, 30).map((ev) => {
        const who = v.bowl.players.find((p) => p.id === ev.actor)?.name ?? ev.actor;
        const when = new Date(ev.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        return h('li', { class: 'small', style: 'padding:.25rem 0;border-bottom:1px solid var(--line)' },
          h('span', { class: 'muted' }, `${when} · `),
          h('strong', null, who),
          ` ${ev.action}`,
          ev.itemId ? ` (${ev.itemId})` : '',
          ev.detail ? ` — ${ev.detail}` : '');
      }));
  });
}

$('add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!transport) return;
  const form = e.target as HTMLFormElement;
  const f = new FormData(form);
  const res = await transport.hostOp({
    op: 'add-item',
    item: {
      label: String(f.get('label') ?? '').trim(),
      categoryId: String(f.get('categoryId') ?? ''),
      tag: String(f.get('tag') ?? '').trim() || undefined,
      size: String(f.get('size') ?? 'normal') as 'normal' | 'small',
      urgent: f.get('urgent') === 'on',
    },
  });
  if (res.ok) {
    form.reset();
    say('Dropped new marble into the bowl!');
  } else {
    say(res.message);
  }
});

function start() {
  if (!hash) {
    $('error').textContent = 'No host token in URL.';
    return;
  }
  if (hash.startsWith('local:')) {
    const localId = hash.slice('local:'.length) || 'potluck';
    const preset = getPreset(localId);
    localTransport = createLocalTransport({
      bowlId: localId,
      role: 'host',
      initialConfig: preset.config,
      initialItems: preset.items,
      deviceId: getDeviceId(),
    });
    transport = localTransport;
  } else {
    transport = createRemoteTransport({
      token: hash,
      role: 'host',
      deviceId: getDeviceId(),
    });
  }

  transport.subscribe(
    (v) => {
      if (v.role !== 'host') {
        $('error').textContent = 'This is not a host link.';
        return;
      }
      $('error').textContent = '';
      view = v;
      draw();
    },
    () => {
      $('error').textContent = 'Could not load this host dashboard. Verify your secret host link.';
    },
  );
}

start();
