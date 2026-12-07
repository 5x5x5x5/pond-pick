import { PRESETS } from '@pond-pick/core';
import { $, forgetBowl, h, loadRecent } from './dom';

function renderRecent() {
  const sec = $('recent-sec');
  const box = $('recent');
  const list = loadRecent();
  if (!list.length) {
    sec.hidden = true;
    return;
  }
  sec.hidden = false;
  box.replaceChildren(
    h('div', { class: 'card' },
      h('ul', { class: 'plain' },
        ...list.map((r) => h('li', { class: 'item-row' },
          h('div', { class: 'what' },
            h('strong', null, r.title),
            h('span', { class: 'muted small' },
              `${r.mode === 'local' ? 'Local' : 'Multiplayer'} · ${r.role === 'host' ? 'Host view' : r.playerName ? `Playing as ${r.playerName}` : 'Player view'}`)),
          h('div', { class: 'actions', style: 'margin-top:0' },
            h('a', { class: 'btn secondary', href: r.path }, 'Open'),
            h('button', {
              type: 'button',
              class: 'quiet',
              onclick: () => {
                forgetBowl(r.id, r.role, r.mode);
                renderRecent();
              },
            }, 'Forget')))))),
  );
}

$('presets').replaceChildren(
  ...PRESETS.map((p) => h('div', { class: 'card preset-card' },
    h('div', null,
      h('div', { class: 'preset-head' },
        h('span', { class: 'preset-emoji', 'aria-hidden': 'true' }, p.emoji),
        h('h3', null, p.name)),
      h('p', { class: 'muted small' }, p.tagline),
      h('p', { class: 'small' }, `${p.items.length} marbles · ${p.config.categories.length} categories`)),
    h('div', { class: 'actions' },
      h('a', { class: 'btn', href: `/play#local:${p.id}` }, 'Play 3D bowl'),
      h('a', { class: 'btn quiet', href: `/host#local:${p.id}` }, 'Host view'),
      h('a', { class: 'btn quiet', href: `/create?preset=${p.id}` }, 'Customize')))),
);

renderRecent();
