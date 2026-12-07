import {
  BUILTIN_CATEGORIES,
  encodeEmbedConfig,
  SAMPLE_ACTION_CONFIG,
  type ActionBowlConfig,
  type ActionMarble,
  type BuiltinActionCategory,
  type PondActionBowlElement,
} from '@pond-pick/embed';
import { $, copyButton, h } from './dom';

const preview = $('preview-bowl') as PondActionBowlElement;
const config: ActionBowlConfig = structuredClone(SAMPLE_ACTION_CONFIG);
let snippetMode: 'script' | 'iframe' = 'script';

const titleIn = $<HTMLInputElement>('emb-title');
const subIn = $<HTMLInputElement>('emb-subtitle');
const visIn = $<HTMLInputElement>('emb-visitors');
const colIn = $<HTMLInputElement>('emb-color');

titleIn.value = config.title ?? '';
subIn.value = config.subtitle ?? '';
visIn.checked = config.visitors ?? true;
colIn.value = config.hippoColor ?? '#5b8fa3';

function sync() {
  config.title = titleIn.value.trim() || undefined;
  config.subtitle = subIn.value.trim() || undefined;
  config.visitors = visIn.checked;
  config.hippoColor = colIn.value;

  preview.config = structuredClone(config);

  const origin = location.origin;
  const encoded = encodeEmbedConfig(config);
  const iframeUrl = `${origin}/embed#cfg=${encoded}`;
  $<HTMLAnchorElement>('open-embed').href = `/embed#cfg=${encoded}`;

  const code = snippetMode === 'script'
    ? `<script src="${origin}/pond-action-bowl.js" defer></script>\n<pond-action-bowl>\n  <script type="application/json">\n${JSON.stringify(config, null, 2).split('\n').map((l) => `    ${l}`).join('\n')}\n  </script>\n</pond-action-bowl>`
    : `<iframe\n  src="${iframeUrl}"\n  title="${(config.title ?? 'Action Bowl').replace(/"/g, '&quot;')}"\n  style="width:100%;min-height:680px;border:0;border-radius:12px;"\n  loading="lazy"\n></iframe>`;

  $<HTMLTextAreaElement>('snippet').value = code;
  $('copy-slot').replaceChildren(copyButton(code, snippetMode === 'script' ? 'Copy Web Component snippet' : 'Copy iframe snippet', 'btn'));
}

function renderActions() {
  $('act-count').textContent = String(config.actions.length);
  const box = $('action-list');
  const cats: BuiltinActionCategory[] = ['signup', 'message', 'donate'];

  box.replaceChildren(
    ...config.actions.map((act: ActionMarble, idx: number) => {
      const cat = (cats.includes(act.category as BuiltinActionCategory) ? act.category : 'signup') as BuiltinActionCategory;
      const isMsg = cat === 'message';

      const destInputs: Node[] = isMsg
        ? [
            h('label', null, 'Email (mailto)', h('input', {
              type: 'text',
              value: act.mailto ?? '',
              placeholder: 'hello@example.org',
              oninput: (e: Event) => {
                act.mailto = (e.target as HTMLInputElement).value.trim() || undefined;
                if (act.mailto) { delete act.sms; delete act.url; }
                sync();
              },
            })),
            h('label', null, 'Or SMS phone', h('input', {
              type: 'text',
              value: act.sms ?? '',
              placeholder: '+15550199',
              oninput: (e: Event) => {
                act.sms = (e.target as HTMLInputElement).value.trim() || undefined;
                if (act.sms) { delete act.mailto; delete act.url; }
                sync();
              },
            })),
            h('label', null, 'Prefilled message body', h('input', {
              type: 'text',
              value: act.body ?? '',
              placeholder: 'Hi! I would love to help...',
              oninput: (e: Event) => {
                act.body = (e.target as HTMLInputElement).value || undefined;
                sync();
              },
            })),
          ]
        : [
            h('label', null, cat === 'donate' ? 'Stripe Payment Link / Donation URL' : 'Sign-up Page URL', h('input', {
              type: 'text',
              value: act.url ?? '',
              placeholder: cat === 'donate' ? 'https://buy.stripe.com/...' : 'https://example.org/signup',
              oninput: (e: Event) => {
                act.url = (e.target as HTMLInputElement).value.trim() || undefined;
                sync();
              },
            })),
          ];

      return h('div', { class: 'builder-row' },
        h('label', null, 'Category', h('select', {
          onchange: (e: Event) => {
            act.category = (e.target as HTMLSelectElement).value as BuiltinActionCategory;
            renderActions();
            sync();
          },
        }, ...cats.map((c) => h('option', { value: c, selected: cat === c }, `${BUILTIN_CATEGORIES[c].icon} ${BUILTIN_CATEGORIES[c].label}`)))),
        h('label', null, 'Title', h('input', {
          type: 'text',
          value: act.title,
          maxlength: 80,
          oninput: (e: Event) => { act.title = (e.target as HTMLInputElement).value; sync(); },
        })),
        h('label', null, 'Short tag', h('input', {
          type: 'text',
          value: act.tag ?? '',
          maxlength: 24,
          placeholder: cat === 'donate' ? '$25' : 'Sat 9 AM',
          oninput: (e: Event) => { act.tag = (e.target as HTMLInputElement).value || undefined; sync(); },
        })),
        ...destInputs,
        h('label', null, 'Description', h('input', {
          type: 'text',
          value: act.description ?? '',
          maxlength: 220,
          placeholder: 'Shown on hover & card',
          oninput: (e: Event) => { act.description = (e.target as HTMLInputElement).value || undefined; sync(); },
        })),
        h('label', null, 'Button text (optional)', h('input', {
          type: 'text',
          value: act.ctaLabel ?? '',
          maxlength: 50,
          placeholder: BUILTIN_CATEGORIES[cat].defaultCta,
          oninput: (e: Event) => { act.ctaLabel = (e.target as HTMLInputElement).value || undefined; sync(); },
        })),
        h('label', { class: 'inline' },
          h('input', {
            type: 'checkbox',
            checked: Boolean(act.urgent),
            onchange: (e: Event) => { act.urgent = (e.target as HTMLInputElement).checked; sync(); },
          }),
          'Priority glow'),
        h('button', {
          type: 'button',
          class: 'quiet',
          disabled: config.actions.length <= 1,
          onclick: () => {
            config.actions.splice(idx, 1);
            renderActions();
            sync();
          },
        }, 'Remove'));
    }),
  );
}

titleIn.addEventListener('input', sync);
subIn.addEventListener('input', sync);
visIn.addEventListener('change', sync);
colIn.addEventListener('input', sync);

$('add-signup').addEventListener('click', () => {
  config.actions.push({ title: 'Volunteer Sign-up', category: 'signup', tag: '2 min', url: 'https://example.org/signup' });
  renderActions();
  sync();
});
$('add-message').addEventListener('click', () => {
  config.actions.push({ title: 'Send a Quick Note', category: 'message', tag: 'Email', mailto: 'hello@example.org', subject: 'Hello!', body: 'I would love to connect.' });
  renderActions();
  sync();
});
$('add-donate').addEventListener('click', () => {
  config.actions.push({ title: 'Support the Fund', category: 'donate', tag: '$25', url: 'https://buy.stripe.com/test_example' });
  renderActions();
  sync();
});

$('tab-script').addEventListener('click', () => {
  snippetMode = 'script';
  $('tab-script').classList.add('active');
  $('tab-iframe').classList.remove('active');
  sync();
});
$('tab-iframe').addEventListener('click', () => {
  snippetMode = 'iframe';
  $('tab-iframe').classList.add('active');
  $('tab-script').classList.remove('active');
  sync();
});

renderActions();
sync();
