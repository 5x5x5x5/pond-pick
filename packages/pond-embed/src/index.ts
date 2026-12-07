import { definePondActionBowl } from './element';

export * from './types';
export * from './widget';
export * from './element';

// Auto-register <pond-action-bowl> when loaded via <script> or ESM in a browser.
definePondActionBowl();
