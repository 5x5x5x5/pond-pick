// Drop-in Shadow DOM Web Component: <pond-action-bowl>
import { WIDGET_CSS } from './styles';
import { SAMPLE_ACTION_CONFIG, type ActionBowlConfig, type ActionBowlHandle } from './types';
import { mountActionBowl } from './widget';

export class PondActionBowlElement extends HTMLElement {
  static observedAttributes = ['src'];

  private shadow: ShadowRoot;
  private handle: ActionBowlHandle | null = null;
  private _config: ActionBowlConfig | null = null;

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = WIDGET_CSS;
    this.shadow.appendChild(style);
  }

  get config(): ActionBowlConfig | null {
    return this._config;
  }

  set config(value: ActionBowlConfig | null) {
    this._config = value;
    if (value && this.isConnected) this.mountOrUpdate(value);
  }

  connectedCallback(): void {
    if (this._config) {
      this.mountOrUpdate(this._config);
      return;
    }
    const inline = this.readInlineJson();
    if (inline) {
      this._config = inline;
      this.mountOrUpdate(inline);
      return;
    }
    const src = this.getAttribute('src');
    if (src) {
      void this.loadFromSrc(src);
      return;
    }
    this._config = SAMPLE_ACTION_CONFIG;
    this.mountOrUpdate(SAMPLE_ACTION_CONFIG);
  }

  attributeChangedCallback(name: string, _oldVal: string | null, newVal: string | null): void {
    if (name === 'src' && newVal && this.isConnected) {
      void this.loadFromSrc(newVal);
    }
  }

  disconnectedCallback(): void {
    this.handle?.destroy();
    this.handle = null;
  }

  spitAll(): void {
    this.handle?.spitAll();
  }

  stir(): void {
    this.handle?.stir();
  }

  private readInlineJson(): ActionBowlConfig | null {
    const script = this.querySelector('script[type="application/json"]');
    if (!script?.textContent) return null;
    try {
      const parsed = JSON.parse(script.textContent) as Partial<ActionBowlConfig>;
      if (parsed && Array.isArray(parsed.actions)) return parsed as ActionBowlConfig;
    } catch {
      console.warn('<pond-action-bowl>: invalid inline JSON config');
    }
    return null;
  }

  private async loadFromSrc(url: string): Promise<void> {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = (await res.json()) as Partial<ActionBowlConfig>;
      if (parsed && Array.isArray(parsed.actions)) {
        this._config = parsed as ActionBowlConfig;
        this.mountOrUpdate(this._config);
      }
    } catch (err) {
      console.warn('<pond-action-bowl>: failed to load config from src', err);
    }
  }

  private mountOrUpdate(cfg: ActionBowlConfig): void {
    if (this.handle) {
      this.handle.update(cfg);
      return;
    }
    this.handle = mountActionBowl(this.shadow, cfg, {
      onCatch: (action) => this.dispatchEvent(new CustomEvent('pond-catch', { detail: action, bubbles: true, composed: true })),
      onSpit: (action) => this.dispatchEvent(new CustomEvent('pond-spit', { detail: action, bubbles: true, composed: true })),
      onActionClick: (action) => this.dispatchEvent(new CustomEvent('pond-action-click', { detail: action, bubbles: true, composed: true })),
    });
  }
}

export function definePondActionBowl(tagName = 'pond-action-bowl'): void {
  if (typeof customElements !== 'undefined' && !customElements.get(tagName)) {
    customElements.define(tagName, PondActionBowlElement);
  }
}
