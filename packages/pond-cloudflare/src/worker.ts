// Cloudflare Worker entrypoint: routes static assets, bowl creation (optional ADMIN_TOKEN), HTTP API, and WebSockets.
import { b64u, PATHS, safeEqual } from '@pond-pick/core';
import { BowlDO } from './bowl-do';
import { checkBowlCreate, type CreateBowlBody } from './validate';

export { BowlDO };

export interface PondEnv {
  BOWL: DurableObjectNamespace<BowlDO>;
  ASSETS?: Fetcher;
  /** Optional secret: when set, POST /api/bowls requires Bearer <ADMIN_TOKEN>. When unset, bowl creation is open. */
  ADMIN_TOKEN?: string;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

const BOWL_ID_RE = /^[A-Za-z0-9_-]{8,16}$/;
const BEARER_RE = /^Bearer ([A-Za-z0-9_-]{8,16})\.([A-Za-z0-9_-]{16,48})$/;

export function createWorkerHandler() {
  return {
    async fetch(req: Request, env: PondEnv): Promise<Response> {
      const url = new URL(req.url);

      if (!url.pathname.startsWith('/api/')) {
        if (env.ASSETS) return env.ASSETS.fetch(req);
        return new Response('Not found', { status: 404 });
      }

      if (url.pathname === '/api/meta' && req.method === 'GET') {
        return json({ adminRequired: Boolean(env.ADMIN_TOKEN) });
      }

      if (url.pathname === '/api/bowls') {
        if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
        const auth = req.headers.get('authorization') ?? '';
        if (env.ADMIN_TOKEN && !safeEqual(auth, `Bearer ${env.ADMIN_TOKEN}`)) {
          return json({ error: 'unauthorized' }, 401);
        }
        const raw = await req.json().catch(() => null);
        const err = checkBowlCreate(raw);
        if (err) return json({ error: err }, 400);
        const { config, items } = raw as CreateBowlBody;
        const id = b64u(6);
        const tokens = { player: b64u(12), host: b64u(12) };
        await env.BOWL.get(env.BOWL.idFromName(id)).init(id, tokens, config, items);
        return json({
          bowlId: id,
          links: {
            player: PATHS.player(`${id}.${tokens.player}`),
            host: PATHS.host(`${id}.${tokens.host}`),
          },
        });
      }

      if (url.pathname === '/api/ws') {
        const bowlId = url.searchParams.get('bowl') ?? '';
        if (!BOWL_ID_RE.test(bowlId)) return json({ error: 'invalid bowl id' }, 400);
        return env.BOWL.get(env.BOWL.idFromName(bowlId)).fetch(req);
      }

      const auth = req.headers.get('authorization') ?? '';
      const m = BEARER_RE.exec(auth);
      if (!m) return json({ error: 'unauthorized' }, 401);
      return env.BOWL.get(env.BOWL.idFromName(m[1])).fetch(req);
    },
  };
}

export default createWorkerHandler();
