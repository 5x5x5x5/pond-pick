import {
  b64u,
  createLocalTransport,
  DEFAULT_RULES,
  FINISH_LABELS,
  getPreset,
  MARBLE_FINISHES,
  PRESETS,
  type BowlConfig,
  type BowlItemInput,
  type CategoryDef,
  type ClaimFieldDef,
  type ClaimFieldType,
  type MarbleFinish,
} from '@pond-pick/core';
import { $, copyButton, h } from './dom';

let config: BowlConfig = structuredClone(PRESETS[0].config);
let items: BowlItemInput[] = structuredClone(PRESETS[0].items);

const queryPreset = new URLSearchParams(location.search).get('preset');
if (queryPreset) {
  const p = getPreset(queryPreset);
  config = structuredClone(p.config);
  items = structuredClone(p.items);
}

// Check if server requires ADMIN_TOKEN for hosted bowls
fetch('/api/meta')
  .then((r) => (r.ok ? r.json() : null))
  .then((meta: { adminRequired?: boolean } | null) => {
    if (meta?.adminRequired) $('admin-box').hidden = false;
  })
  .catch(() => {
    /* static-only dev server without worker */
  });

function loadPreset(presetId: string | 'blank') {
  if (presetId === 'blank') {
    config = {
      title: 'My Choosing Bowl',
      subtitle: '',
      instructions: 'Catch a marble to inspect it, then confirm in your tray.',
      categories: [
        { id: 'general', label: 'General', icon: '✨', color: '#2a6f7c', finish: 'clear' },
        { id: 'bonus', label: 'Bonus', icon: '⭐', color: '#d4a946', finish: 'gold' },
      ],
      claimFields: [
        { id: 'note', label: 'Details or note (optional)', type: 'text', required: false, placeholder: 'Add a quick note' },
      ],
      rules: { ...DEFAULT_RULES },
    };
    items = [
      { label: 'First Item', categoryId: 'general', tag: 'Slot 1' },
      { label: 'Second Item', categoryId: 'general', tag: 'Slot 2' },
      { label: 'Bonus Item', categoryId: 'bonus', size: 'small' },
    ];
  } else {
    const p = getPreset(presetId);
    config = structuredClone(p.config);
    items = structuredClone(p.items);
  }
  syncInputsFromState();
  renderAll();
}

function syncInputsFromState() {
  $<HTMLInputElement>('cfg-title').value = config.title;
  $<HTMLInputElement>('cfg-subtitle').value = config.subtitle ?? '';
  $<HTMLInputElement>('cfg-instructions').value = config.instructions ?? '';
  $<HTMLInputElement>('cfg-hold').value = String(config.rules.holdSeconds);
  $<HTMLInputElement>('cfg-max-held').value = String(config.rules.maxHeldPerPlayer);
  $<HTMLInputElement>('cfg-max-claims').value = config.rules.maxClaimsPerPlayer ? String(config.rules.maxClaimsPerPlayer) : '';
  $<HTMLInputElement>('cfg-visitors').checked = config.rules.visitors;
  $<HTMLInputElement>('cfg-cancel').checked = config.rules.allowCancel;
  $<HTMLInputElement>('cfg-urgent-cancel').checked = config.rules.markCancelledUrgent;
}

function readTopConfig() {
  config.title = $<HTMLInputElement>('cfg-title').value.trim() || 'Untitled Bowl';
  config.subtitle = $<HTMLInputElement>('cfg-subtitle').value.trim() || undefined;
  config.instructions = $<HTMLInputElement>('cfg-instructions').value.trim() || undefined;
  config.rules.holdSeconds = Math.max(30, Math.min(3600, Number($<HTMLInputElement>('cfg-hold').value) || 300));
  config.rules.maxHeldPerPlayer = Math.max(1, Math.min(20, Number($<HTMLInputElement>('cfg-max-held').value) || 8));
  const mc = $<HTMLInputElement>('cfg-max-claims').value.trim();
  config.rules.maxClaimsPerPlayer = mc ? Math.max(1, Math.min(100, Number(mc))) : null;
  config.rules.visitors = $<HTMLInputElement>('cfg-visitors').checked;
  config.rules.allowCancel = $<HTMLInputElement>('cfg-cancel').checked;
  config.rules.markCancelledUrgent = $<HTMLInputElement>('cfg-urgent-cancel').checked;
}

function renderCategories() {
  const box = $('cat-list');
  box.replaceChildren(
    ...config.categories.map((cat: CategoryDef, idx: number) => h('div', { class: 'builder-row' },
      h('label', null, 'Label', h('input', {
        type: 'text',
        value: cat.label,
        maxlength: 40,
        oninput: (e: Event) => {
          cat.label = (e.target as HTMLInputElement).value;
          renderItems();
        },
      })),
      h('label', null, 'Emoji', h('input', {
        type: 'text',
        value: cat.icon,
        maxlength: 8,
        oninput: (e: Event) => (cat.icon = (e.target as HTMLInputElement).value || '✨'),
      })),
      h('label', null, 'Color', h('input', {
        type: 'color',
        value: cat.color,
        oninput: (e: Event) => (cat.color = (e.target as HTMLInputElement).value),
      })),
      h('label', null, '3D Finish', h('select', {
        onchange: (e: Event) => (cat.finish = (e.target as HTMLSelectElement).value as MarbleFinish),
      }, ...MARBLE_FINISHES.map((f) => h('option', { value: f, selected: cat.finish === f }, FINISH_LABELS[f])))),
      h('button', {
        type: 'button',
        class: 'quiet',
        disabled: config.categories.length <= 1,
        onclick: () => {
          const removedId = cat.id;
          config.categories.splice(idx, 1);
          const fallback = config.categories[0].id;
          for (const it of items) if (it.categoryId === removedId) it.categoryId = fallback;
          renderAll();
        },
      }, 'Remove'))),
  );

  // Sync bulk category dropdown
  const bulkCat = $<HTMLSelectElement>('bulk-cat');
  bulkCat.replaceChildren(...config.categories.map((c) => h('option', { value: c.id }, `${c.icon} ${c.label}`)));
}

function renderFields() {
  const box = $('field-list');
  if (!config.claimFields.length) {
    box.replaceChildren(h('p', { class: 'muted small' }, 'No extra fields — players will confirm marbles with a single click.'));
    return;
  }
  const types: ClaimFieldType[] = ['text', 'select', 'checkbox', 'textarea', 'date'];
  box.replaceChildren(
    ...config.claimFields.map((field: ClaimFieldDef, idx: number) => h('div', { class: 'builder-row' },
      h('label', null, 'Field label', h('input', {
        type: 'text',
        value: field.label,
        maxlength: 80,
        oninput: (e: Event) => (field.label = (e.target as HTMLInputElement).value),
      })),
      h('label', null, 'Type', h('select', {
        onchange: (e: Event) => {
          field.type = (e.target as HTMLSelectElement).value as ClaimFieldType;
          if (field.type === 'select' && !field.options?.length) field.options = ['Option A', 'Option B'];
          renderFields();
        },
      }, ...types.map((t) => h('option', { value: t, selected: field.type === t }, t)))),
      field.type === 'select'
        ? h('label', null, 'Options (comma-separated)', h('input', {
            type: 'text',
            value: (field.options ?? []).join(', '),
            oninput: (e: Event) => {
              field.options = (e.target as HTMLInputElement).value.split(',').map((s) => s.trim()).filter(Boolean);
            },
          }))
        : h('label', null, 'Placeholder', h('input', {
            type: 'text',
            value: field.placeholder ?? '',
            maxlength: 120,
            oninput: (e: Event) => (field.placeholder = (e.target as HTMLInputElement).value || undefined),
          })),
      h('label', { class: 'inline' },
        h('input', {
          type: 'checkbox',
          checked: Boolean(field.required),
          onchange: (e: Event) => (field.required = (e.target as HTMLInputElement).checked),
        }),
        'Required'),
      h('button', {
        type: 'button',
        class: 'quiet',
        onclick: () => {
          config.claimFields.splice(idx, 1);
          renderFields();
        },
      }, 'Remove'))),
  );
}

function renderItems() {
  $('item-count').textContent = String(items.length);
  const box = $('item-list');
  box.replaceChildren(
    ...items.map((it: BowlItemInput, idx: number) => h('div', { class: 'builder-row' },
      h('label', null, 'Marble label', h('input', {
        type: 'text',
        value: it.label,
        maxlength: 80,
        oninput: (e: Event) => (it.label = (e.target as HTMLInputElement).value),
      })),
      h('label', null, 'Category', h('select', {
        onchange: (e: Event) => (it.categoryId = (e.target as HTMLSelectElement).value),
      }, ...config.categories.map((c) => h('option', { value: c.id, selected: it.categoryId === c.id }, `${c.icon} ${c.label}`)))),
      h('label', null, 'Short tag', h('input', {
        type: 'text',
        value: it.tag ?? '',
        maxlength: 24,
        placeholder: 'e.g. 9am / P1',
        oninput: (e: Event) => (it.tag = (e.target as HTMLInputElement).value || undefined),
      })),
      h('label', null, 'Size', h('select', {
        onchange: (e: Event) => (it.size = (e.target as HTMLSelectElement).value as 'normal' | 'small'),
      },
      h('option', { value: 'normal', selected: (it.size ?? 'normal') === 'normal' }, 'Normal'),
      h('option', { value: 'small', selected: it.size === 'small' }, 'Small'))),
      h('label', { class: 'inline' },
        h('input', {
          type: 'checkbox',
          checked: Boolean(it.urgent),
          onchange: (e: Event) => (it.urgent = (e.target as HTMLInputElement).checked),
        }),
        'Urgent glow'),
      h('button', {
        type: 'button',
        class: 'quiet',
        onclick: () => {
          items.splice(idx, 1);
          renderItems();
        },
      }, 'Remove'))),
  );
}

function renderAll() {
  renderCategories();
  renderFields();
  renderItems();
}

$('preset-bar').replaceChildren(
  h('span', { class: 'muted small' }, 'Load template:'),
  ...PRESETS.map((p) => h('button', {
    type: 'button',
    class: 'chip',
    onclick: () => loadPreset(p.id),
  }, `${p.emoji} ${p.name}`)),
  h('button', {
    type: 'button',
    class: 'chip',
    onclick: () => loadPreset('blank'),
  }, '✨ Start blank'),
);

$('add-cat').addEventListener('click', () => {
  const id = `cat_${b64u(4).replace(/[^a-zA-Z0-9]/g, '')}`;
  config.categories.push({ id, label: 'New Category', icon: '🎯', color: '#5b8fa3', finish: 'clear' });
  renderAll();
});

$('add-field').addEventListener('click', () => {
  const id = `f_${b64u(4).replace(/[^a-zA-Z0-9]/g, '')}`;
  config.claimFields.push({ id, label: 'Notes', type: 'text', required: false, placeholder: '' });
  renderFields();
});

$('add-item').addEventListener('click', () => {
  items.push({ label: `Item ${items.length + 1}`, categoryId: config.categories[0].id });
  renderItems();
});

$('bulk-add').addEventListener('click', () => {
  const ta = $<HTMLTextAreaElement>('bulk-text');
  const catId = $<HTMLSelectElement>('bulk-cat').value || config.categories[0].id;
  const lines = ta.value.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const label of lines) items.push({ label: label.slice(0, 80), categoryId: catId });
  ta.value = '';
  renderItems();
});

function buildPayload(): { config: BowlConfig; items: BowlItemInput[] } | string {
  readTopConfig();
  const cleanItems = items.filter((i) => i.label.trim().length > 0);
  if (!cleanItems.length) return 'Add at least one marble item before launching.';
  if (!config.categories.length) return 'Add at least one category.';
  return { config: structuredClone(config), items: structuredClone(cleanItems) };
}

function showCreatedLinks(mode: 'local' | 'remote', playerPath: string, hostPath: string) {
  const box = $('created-links');
  const fullPlayer = location.origin + playerPath;
  const fullHost = location.origin + hostPath;
  box.hidden = false;
  box.replaceChildren(
    h('h3', { style: 'margin-top:0' }, mode === 'local' ? 'Local bowl ready!' : 'Live multiplayer bowl created!'),
    h('p', { class: 'small' },
      mode === 'local'
        ? 'Saved in this browser (supports Pass-and-Play and multi-tab racing).'
        : 'Share the Player link with your group, and keep the Host link private for managing items and claims.'),
    h('div', { class: 'card' },
      h('strong', null, 'Player link (share with participants)'),
      h('div', { class: 'url-box', style: 'margin:.35rem 0' }, fullPlayer),
      h('div', { class: 'actions', style: 'margin-top:.4rem' },
        h('a', { class: 'btn', href: playerPath }, 'Open 3D bowl'),
        copyButton(fullPlayer, 'Copy player link'))),
    h('div', { class: 'card' },
      h('strong', null, 'Host link (keep private)'),
      h('div', { class: 'url-box', style: 'margin:.35rem 0' }, fullHost),
      h('div', { class: 'actions', style: 'margin-top:.4rem' },
        h('a', { class: 'btn secondary', href: hostPath }, 'Open host dashboard'),
        copyButton(fullHost, 'Copy host link'))),
  );
  box.scrollIntoView({ behavior: 'smooth' });
}

$('launch-local').addEventListener('click', () => {
  $('create-msg').textContent = '';
  const payload = buildPayload();
  if (typeof payload === 'string') return void ($('create-msg').textContent = payload);
  const id = `custom-${b64u(5)}`;
  const t = createLocalTransport({ bowlId: id, initialConfig: payload.config, initialItems: payload.items, persist: true });
  t.destroy();
  showCreatedLinks('local', `/play#local:${id}`, `/host#local:${id}`);
});

$('launch-remote').addEventListener('click', async () => {
  $('create-msg').textContent = '';
  const payload = buildPayload();
  if (typeof payload === 'string') return void ($('create-msg').textContent = payload);
  const btn = $<HTMLButtonElement>('launch-remote');
  btn.disabled = true;
  const adminToken = $<HTMLInputElement>('admin-token').value.trim();
  try {
    const res = await fetch('/api/bowls', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as { error?: string; links?: { player: string; host: string } } | null;
    if (!res.ok || !data?.links) {
      if (res.status === 401) $('admin-box').hidden = false;
      $('create-msg').textContent = data?.error
        ? `Server rejected bowl: ${data.error}`
        : `Could not create multiplayer bowl (HTTP ${res.status}). If running Vite-only without Wrangler, use "Launch Local Bowl".`;
      return;
    }
    showCreatedLinks('remote', data.links.player, data.links.host);
  } catch {
    $('create-msg').textContent = 'Could not reach the Worker API. Use "Launch Local / Pass-and-Play Bowl" or run `npm run dev` with Wrangler.';
  } finally {
    btn.disabled = false;
  }
});

syncInputsFromState();
renderAll();
