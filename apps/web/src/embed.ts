import {
  decodeEmbedConfig,
  SAMPLE_ACTION_CONFIG,
  type ActionBowlConfig,
  type PondActionBowlElement,
} from '@pond-pick/embed';

const el = document.getElementById('bowl') as PondActionBowlElement;

function readHashConfig(): ActionBowlConfig | null {
  const hash = location.hash.slice(1);
  if (!hash.startsWith('cfg=')) return null;
  return decodeEmbedConfig(hash.slice(4));
}

el.config = readHashConfig() ?? SAMPLE_ACTION_CONFIG;

window.addEventListener('hashchange', () => {
  const next = readHashConfig();
  if (next) el.config = next;
});

// Allow parent webpages to push config dynamically via postMessage
window.addEventListener('message', (ev: MessageEvent) => {
  const data = ev.data as { type?: string; config?: ActionBowlConfig } | null;
  if (data?.type === 'pond-action-bowl:config' && data.config && Array.isArray(data.config.actions)) {
    el.config = data.config;
  }
});

// Notify parent iframe host of height changes for smooth auto-resizing
if (window.parent !== window && typeof ResizeObserver !== 'undefined') {
  const ro = new ResizeObserver(() => {
    window.parent.postMessage({ type: 'pond-action-bowl:resize', height: document.documentElement.scrollHeight }, '*');
  });
  ro.observe(document.body);
}
