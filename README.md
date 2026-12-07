# Pond Pick

A domain-agnostic, multiplayer **3D hippo marble choosing game** and **Hold-then-Confirm** coordination engine — extracted and re-architected cleanly from [marble-pond](https://github.com/5x5x5x5/marble-pond) so any group sign-up (potlucks, volunteer shifts, household chores, team bug bashes, event tasks) can run as a calm, playful choosing bowl.

## Monorepo Packages

| Package | Description | Runtime Dependencies |
| --- | --- | --- |
| [`@pond-pick/3d`](./packages/pond-3d) | Framework-agnostic Three.js 3D hippo marble engine (procedural hippos, 5 glass/band finishes, ripple water shader, caustics, WebAudio, 2D circle physics, auto FPS tiering, hover hit-testing). | `three` only |
| [`@pond-pick/embed`](./packages/pond-embed) | **Stateless, zero-backend embeddable widget** (`<pond-action-bowl>` Shadow-DOM Web Component + single-file `pond-action-bowl.js` bundle) for collecting **Sign-up**, **Send a message**, and **Stripe Donation** action cards on any webpage. | `@pond-pick/3d` only |
| [`@pond-pick/core`](./packages/pond-core) | Pure TypeScript Hold-then-Confirm choosing engine (`pool → held → claimed \| spit \| expired \| cancelled`), dynamic claim field validation, pluggable `RuleHooks`, privacy-filtered views, starter presets, and 3 transports (`LocalTransport` with `BroadcastChannel` + Pass-and-Play, `WebSocketTransport`, adaptive `HttpPollingTransport`). | **Zero** |
| [`@pond-pick/cloudflare`](./packages/pond-cloudflare) | Cloudflare Worker + single-threaded SQLite Durable Object (`BowlDO`) with Hibernatable WebSockets, zero-race commits, per-device reclaim rate limiting, and optional `ADMIN_TOKEN` gating. | `@pond-pick/core` |
| [`@pond-pick/web`](./apps/web) | Standalone multi-page Vite app & interactive playground: Landing + 4 instant offline/Pass-and-Play presets, guided Bowl Builder (`/create`), Player 3D Bowl + accessible List fallback (`/play`), and Host Dashboard (`/host`). | All 3 packages |

## Quickstart

```bash
npm install
npm test          # Vitest unit & validation suites
npm run typecheck # Strict TypeScript across all workspaces
npm run dev:web   # Fast local Vite dev server (offline / Pass-and-Play / multi-tab BroadcastChannel)
npm run dev       # Build web + run full-stack Cloudflare Worker + Durable Object locally
npm run deploy    # Build web + deploy to Cloudflare Workers
```

### Optional Server Gating

By default, `POST /api/bowls` is open (with strict payload validation and item limits) so anyone can create a hosted multiplayer bowl. To gate hosted bowl creation behind an organizer secret, set `ADMIN_TOKEN` via Wrangler:

```bash
npx wrangler secret put ADMIN_TOKEN --config apps/web/wrangler.jsonc
```

Local / Pass-and-Play bowls always remain open and work completely offline.

## Using the Packages Directly

### 0. Drop-in Stateless Webpage Embed (`@pond-pick/embed`)

No login, no server, no state saved — visitors catch marbles right away to collect **Sign up**, **Send a message** (`mailto:` / `sms:` + one-click Copy), and **Stripe Donation** action cards. Use `/embed-builder` to customize visually and generate either snippet:

**Option A — Single-file `<script>` Web Component (Shadow DOM isolated):**

```html
<script src="https://your-domain/pond-action-bowl.js" defer></script>
<pond-action-bowl>
  <script type="application/json">
    {
      "title": "Ways to pitch in",
      "actions": [
        { "title": "Saturday Cleanup", "category": "signup", "tag": "Sat 9 AM", "url": "https://example.org/signup" },
        { "title": "Email Organizers", "category": "message", "mailto": "hello@example.org", "subject": "Count me in!", "body": "I'd love to help." },
        { "title": "Sponsor a Tool Kit", "category": "donate", "tag": "$25", "url": "https://buy.stripe.com/..." }
      ]
    }
  </script>
</pond-action-bowl>
```

**Option B — Hosted `<iframe>` Embed (`/embed#cfg=...`):**

```html
<iframe
  src="https://your-domain/embed#cfg=<base64url-config>"
  title="Ways to pitch in"
  style="width:100%;min-height:680px;border:0;border-radius:12px;"
  loading="lazy"
></iframe>
```

### 1. Embed only the 3D Hippo Bowl (`@pond-pick/3d`)

`@pond-pick/3d` has zero dependency on `@pond-pick/core` or any backend:

```ts
import { mountPond3D } from '@pond-pick/3d';

const pond = mountPond3D(document.getElementById('stage')!, {
  async onCatch(marbleId, angle) {
    const ok = await myBackend.reserve(marbleId, angle);
    return ok; // returning false spits the marble back into the bowl with a pop!
  },
  onHover(info) {
    // info: { marble, x, y, rPx, held } | null
  },
});

pond.setState({
  marbles: [
    { id: 'm1', label: 'Setup Tents', icon: '⛺', color: '#d98e54', finish: 'woven', tag: '7:30 AM', urgent: true },
    { id: 'm2', label: 'Water Stop', icon: '💧', color: '#2a9d8f', finish: 'striped', tag: '9:00 AM' },
  ],
  held: [],
  me: { color: '#5b8fa3' },
  others: [{ id: 'p1', name: 'Maya', color: '#c8553d', online: true }],
});
```

### 2. Use the Headless Choosing Engine (`@pond-pick/core`)

```ts
import { createBowl, join, catchItem, confirmClaim, tick, getPreset } from '@pond-pick/core';

const preset = getPreset('volunteer');
let { bowl } = createBowl(preset.config, preset.items, { id: 'demo', tokens: { player: 'p', host: 'h' } }, Date.now());
bowl = join(bowl, Date.now(), 'device-1', { name: 'Maya', color: '#5b8fa3' }, 'sec', 'maple-otter-river').bowl;

const caught = catchItem(bowl, Date.now(), 'device-1', bowl.items[0].id);
const kept = confirmClaim(caught.bowl, Date.now(), 'device-1', {
  itemId: bowl.items[0].id,
  fields: { shirt: 'M', early: true },
}, 'claim-token');
```

You can also pass custom `RuleHooks` (`canCatch`, `canConfirm`) to enforce domain-specific constraints (time-slot conflicts, dietary rules, team quotas) without modifying `@pond-pick/core`.
