// Domain-agnostic 3D Hippo Marble Bowl engine.
import {
  ACESFilmicToneMapping,
  Matrix4,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';
import { PondAudio } from './audio';
import { Fx } from './fx';
import { Hippo, LUNGE_DIST, LUNGE_S } from './hippo';
import { disposeLabels, nameTexture } from './labels';
import { LABEL_LIFT, labelPx, MarbleObj } from './marbles';
import { Materials } from './materials';
import { freeSpot, MARBLE_R, POND_R, SMALL_R, step, stir, type Body } from './physics';
import { LIP_OUT, Stage } from './stage';
import type { HippoActor, MarbleVisual, Pond3DHandle, Pond3DOptions, PondHover, PondSceneState, Tier } from './types';
import { Water, WATER_Y } from './water';

export * from './types';

const MAX_AIM = (40 * Math.PI) / 180;
const AIM_SPEED = 1.6;
const OWN_SIZE = 1;
const OTHER_SIZE = 0.72;
const VISITOR_PREFIX = 'visitor:';
const DEFAULT_VISITORS: HippoActor[] = [
  ['Pip', '#d98e73'],
  ['Milo', '#7fa878'],
  ['Nora', '#c9a24d'],
].map(([name, color]) => ({ id: VISITOR_PREFIX + name, name, color, online: true }));
const MOUTH_R = 0.57;
const TILT = (26 * Math.PI) / 180;
const TARGET = new Vector3(0, 0, 0.9);
const GRAVITY = 30;
const DEFAULT_ARIA =
  'Hippo marble bowl. Left and right arrow keys aim the hippo, space lunges to catch a marble, S stirs the bowl. Drag left or right and release to lunge.';

interface OtherHippo {
  hippo: Hippo;
  name: Sprite;
  aspect: number;
  actor: HippoActor;
}

function sameLook(a: MarbleVisual, b: MarbleVisual): boolean {
  return (
    a.label === b.label
    && a.icon === b.icon
    && a.color === b.color
    && a.finish === b.finish
    && a.tag === b.tag
    && a.size === b.size
    && Boolean(a.urgent) === Boolean(b.urgent)
  );
}

/** Mounts the interactive 3D hippo marble bowl into `container`. Throws if WebGL 2 is unavailable. */
export function mountPond3D(container: HTMLElement, options: Pond3DOptions): Pond3DHandle {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL 2 is not available');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', options.ariaLabel ?? DEFAULT_ARIA);
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;user-select:none;-webkit-user-select:none';
  container.appendChild(canvas);

  const renderer = new WebGLRenderer({ canvas, context: gl, antialias: true });
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;

  const scene = new Scene();
  const audio = new PondAudio();
  let tier: Tier = 'high';
  const camera = new PerspectiveCamera(36, 1, 1, 200);
  const mats = new Materials();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const maxOthers = options.maxOthers ?? 10;
  const lungeCooldownMs = options.lungeCooldownMs ?? 500;
  const visitorPool: HippoActor[] =
    options.visitors === false
      ? []
      : Array.isArray(options.visitors)
        ? options.visitors.map((v) => ({ ...v, id: v.id.startsWith(VISITOR_PREFIX) ? v.id : VISITOR_PREFIX + v.id }))
        : DEFAULT_VISITORS;

  const stage = new Stage(scene, renderer, coarse);
  const water = new Water(scene, stage.key.position);
  const fx = new Fx(scene);

  function withBlob(h: Hippo): Hippo {
    const blob = new Mesh(new PlaneGeometry(3.2, 4.4).rotateX(-Math.PI / 2), mats.blob());
    blob.name = 'blob';
    blob.position.set(0, 0.03, 1.3);
    blob.visible = tier === 'medium';
    h.root.add(blob);
    return h;
  }

  const seatOwn = POND_R + 1.25;
  let own = makeOwn('#5b8fa3');
  const others = new Map<string, OtherHippo>();
  function makeOwn(color: string): Hippo {
    const h = withBlob(new Hippo(color, OWN_SIZE, mats.hippo));
    h.root.position.set(0, 0, seatOwn);
    scene.add(h.root);
    return h;
  }

  function seatOthers(): void {
    const list = [...others.values()].sort((a, b) => a.actor.id.localeCompare(b.actor.id));
    if (!list.length) return;
    const spread = (cssW / cssH < 0.8 ? 150 : 280) * (Math.PI / 180);
    list.forEach((o, i) => {
      const phi = Math.PI - spread / 2 + (spread * (i + 0.5)) / list.length;
      const d = POND_R + 1.05;
      o.hippo.root.position.set(Math.sin(phi) * d, 0, Math.cos(phi) * d);
      o.hippo.root.rotation.y = phi;
    });
  }

  function nameSprite(): Sprite {
    const s = new Sprite(new SpriteMaterial({ depthTest: false, transparent: true, toneMapped: false }));
    s.renderOrder = 11;
    s.center.set(0.5, 0);
    return s;
  }

  const marbles = new Map<string, MarbleObj>();
  const pending = new Set<string>();
  const caught = new Set<string>();
  let lastState: PondSceneState | null = null;
  const seenLunges = new Set<string>();

  function addMarble(v: MarbleVisual, at?: { x: number; z: number }): MarbleObj {
    const bodies = [...marbles.values()].map((m) => m.body);
    const p = at ?? freeSpot(bodies, v.size === 'small' ? SMALL_R : MARBLE_R);
    const m = new MarbleObj(v, p.x, p.z, mats);
    marbles.set(v.id, m);
    scene.add(m.group);
    return m;
  }

  function removeMarble(m: MarbleObj): void {
    scene.remove(m.group);
    m.dispose();
    marbles.delete(m.view.id);
  }

  function setState(state: PondSceneState): void {
    lastState = state;
    const ids = new Set(state.marbles.map((m) => m.id));
    for (const id of caught) if (!ids.has(id)) caught.delete(id);
    for (const m of marbles.values()) {
      if (!ids.has(m.view.id) && m.life !== 'eaten' && m.life !== 'leave') {
        m.life = 'leave';
        m.t = 0;
      }
    }
    for (const v of state.marbles) {
      if (pending.has(v.id) || caught.has(v.id)) continue;
      const m = marbles.get(v.id);
      if (m && m.life !== 'leave' && !sameLook(m.view, v)) {
        removeMarble(m);
        const n = addMarble(v, m.body);
        Object.assign(n.body, { vx: m.body.vx, vz: m.body.vz });
        n.life = 'roll';
        n.y = n.body.r;
      } else if (m && m.life !== 'leave') {
        m.view = v;
      } else {
        if (m) removeMarble(m);
        addMarble(v);
      }
    }

    const ranked = [...state.others].sort(
      (a, b) => Number(b.online) - Number(a.online) || (b.priority ?? 0) - (a.priority ?? 0),
    );
    const visitorCount = Math.max(0, Math.min(visitorPool.length, 3 - state.others.length));
    const actors = [...ranked.slice(0, maxOthers), ...visitorPool.slice(0, visitorCount)];
    const actorIds = new Set(actors.map((h) => h.id));
    let reseat = false;
    for (const [id, o] of others) {
      if (actorIds.has(id)) continue;
      scene.remove(o.hippo.root);
      o.hippo.dispose();
      o.name.material.dispose();
      others.delete(id);
      reseat = true;
    }
    for (const actor of actors) {
      let o = others.get(actor.id);
      if (o && o.actor.color !== actor.color) {
        scene.remove(o.hippo.root);
        o.hippo.dispose();
        o.name.material.dispose();
        o = undefined;
      }
      if (!o) {
        const hippo = withBlob(new Hippo(actor.color, OTHER_SIZE, mats.hippo));
        const name = nameSprite();
        hippo.root.add(name);
        name.position.set(0, 3.4, 1.6);
        scene.add(hippo.root);
        o = { hippo, name, actor, aspect: 1 };
        others.set(actor.id, o);
        reseat = true;
      }
      const label = nameTexture(actor.name, actor.color, !actor.online);
      o.name.material.map = label.tex;
      o.aspect = label.aspect;
      o.actor = actor;
      o.hippo.asleep = !actor.online;
    }
    if (reseat) resize();

    const keys = new Set<string>();
    for (const l of state.lunges ?? []) {
      const key = `${l.actorId}:${l.time}`;
      keys.add(key);
      if (seenLunges.has(key)) continue;
      const o = others.get(l.actorId);
      if (!o) continue;
      o.hippo.asleep = false;
      o.hippo.aim = Math.max(-MAX_AIM, Math.min(MAX_AIM, l.angle));
      o.hippo.lunge();
      if (l.caught) setTimeout(() => o.hippo.chomp(), LUNGE_S * 450);
    }
    seenLunges.clear();
    for (const k of keys) seenLunges.add(k);

    if (state.me && state.me.color !== own.color) {
      scene.remove(own.root);
      own.dispose();
      own = makeOwn(state.me.color);
    }
    updateBelly();
    showHeld(state.held ?? []);
  }

  const heldShown = new Map<string, MarbleObj>();
  function showHeld(held: MarbleVisual[]): void {
    for (const [id, m] of heldShown) {
      if (held.some((h) => h.id === id)) continue;
      scene.remove(m.group);
      m.dispose();
      heldShown.delete(id);
    }
    held.forEach((v, i) => {
      let m = heldShown.get(v.id);
      if (!m) {
        m = new MarbleObj(v, 0, 0, mats);
        m.label.visible = false;
        m.caustic.visible = false;
        m.group.scale.setScalar(0.8);
        heldShown.set(v.id, m);
        scene.add(m.group);
      }
      const n = Math.floor(i / 2);
      const col = n % 3;
      const row = Math.floor(n / 3);
      m.group.position.set(
        (i % 2 ? 1 : -1) * (2.05 + col * 1.15),
        m.body.r * 0.8,
        seatOwn + 0.85 + row * 1.15 + (col % 2) * 0.25,
      );
    });
  }

  function updateBelly(): void {
    const heldIds = new Set([...(lastState?.held?.map((h) => h.id) ?? []), ...pending, ...caught]);
    own.bellyCount = Math.max(heldIds.size, lastState?.me?.heldCount ?? 0);
  }

  // ---- Input ----
  let aim = 0;
  const keys = { left: false, right: false };
  let cooldownUntil = 0;
  let lungeLive = false;
  let lungeCaught = false;
  let drag: { id: number; x: number; aim: number } | null = null;
  let hoverPt: { x: number; y: number } | null = null;
  let hoverShownId: string | null = null;

  const clearHover = () => {
    hoverPt = null;
    if (hoverShownId !== null) {
      hoverShownId = null;
      options.onHover?.(null);
    }
    if (!drag) canvas.style.cursor = '';
  };

  function clampAim(a: number): number {
    return Math.max(-MAX_AIM, Math.min(MAX_AIM, a));
  }

  function lunge(): void {
    const now = performance.now();
    if (now < cooldownUntil || own.lunging) return;
    cooldownUntil = now + lungeCooldownMs;
    own.lunge();
    lungeLive = true;
    lungeCaught = false;
  }

  const onKeyDown = (e: KeyboardEvent) => {
    audio.unlock();
    if (e.key === 'ArrowLeft') keys.left = true;
    else if (e.key === 'ArrowRight') keys.right = true;
    else if (e.key === 's' || e.key === 'S') bigStir();
    else if (e.key === ' ' || e.code === 'Space') {
      if (!e.repeat) lunge();
    } else return;
    e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') keys.left = false;
    if (e.key === 'ArrowRight') keys.right = false;
  };
  const onBlur = () => {
    keys.left = keys.right = false;
  };
  const onPointerDown = (e: PointerEvent) => {
    audio.unlock();
    if (e.button !== 0 || drag) return;
    clearHover();
    canvas.style.cursor = 'grabbing';
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, aim };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (drag && e.pointerId === drag.id) {
      aim = clampAim(drag.aim + ((e.clientX - drag.x) / (canvas.clientWidth * 0.6)) * MAX_AIM * 2);
      return;
    }
    if (!drag && e.pointerType !== 'touch' && options.onHover) {
      const rect = canvas.getBoundingClientRect();
      hoverPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    canvas.style.cursor = '';
    if (e.type === 'pointerup') lunge();
  };
  const onPointerLeave = () => clearHover();

  canvas.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);

  // ---- Catching & visitors ----
  const mouth = new Vector3();
  const visiting = new Map<MarbleObj, Hippo>();
  const grabbing = new Set<Hippo>();
  let visitIn = 5;

  function touching(h: Hippo): MarbleObj | null {
    h.mouthWorld(mouth);
    for (const m of marbles.values()) {
      if (m.life === 'roll' && Math.hypot(m.body.x - mouth.x, m.body.z - mouth.z) - m.body.r < MOUTH_R) return m;
    }
    return null;
  }

  function bigStir(): void {
    stir(bodies, 7, Math.random() < 0.5 ? 1 : -1);
    water.ripple(0, 0, 0.2);
    audio.unlock();
    audio.splash();
  }

  function visitors(dt: number): void {
    if (calm || !visitorPool.length) return;
    visitIn -= dt;
    if (visitIn <= 0) {
      visitIn = (reducedMotion ? 14 : 5) + Math.random() * 5;
      const vs = [...others.values()].filter(
        (o) => o.actor.id.startsWith(VISITOR_PREFIX) && !o.hippo.lunging && ![...visiting.values()].includes(o.hippo),
      );
      const o = vs[Math.floor(Math.random() * vs.length)];
      if (o) {
        const aims: number[] = [];
        for (const m of marbles.values()) {
          if (m.life !== 'roll') continue;
          const l = o.hippo.root.worldToLocal(new Vector3(m.body.x, 0, m.body.z));
          const a = Math.atan2(l.x, -l.z);
          if (Math.abs(a) < MAX_AIM && Math.hypot(l.x, l.z) * o.hippo.root.scale.x < 8) aims.push(a);
        }
        o.hippo.aim = aims.length ? aims[Math.floor(Math.random() * aims.length)] : (Math.random() * 2 - 1) * MAX_AIM;
        o.hippo.lunge();
        grabbing.add(o.hippo);
      }
    }
    for (const h of grabbing) {
      if (!h.lunging) grabbing.delete(h);
      if (!h.lunging || h.ext < 0.3) continue;
      const m = touching(h);
      if (!m) continue;
      grabbing.delete(h);
      visiting.set(m, h);
      m.life = 'eaten';
      m.t = 0;
      m.from.copy(m.group.position);
      h.chomp();
      water.ripple(m.body.x, m.body.z, 0.1);
      setTimeout(() => {
        visiting.delete(m);
        if (destroyed || marbles.get(m.view.id) !== m) return;
        spitOut(m, h);
        audio.pop();
      }, 1500 + Math.random() * 1500);
    }
  }

  function checkCatch(): void {
    if (!lungeLive) return;
    if (!own.lunging) {
      lungeLive = false;
      if (!lungeCaught) options.onMiss?.(aim);
      return;
    }
    if (lungeCaught || own.ext < 0.3) return;
    own.mouthWorld(mouth);
    let best: MarbleObj | null = null;
    let bestD = Infinity;
    for (const m of marbles.values()) {
      if (m.life !== 'roll' && !(m.life === 'drop' && m.y < 1.5)) continue;
      const d = Math.hypot(m.body.x - mouth.x, m.body.z - mouth.z) - m.body.r;
      if (d < MOUTH_R && d < bestD) {
        best = m;
        bestD = d;
      }
    }
    if (!best) return;
    lungeCaught = true;
    catchMarble(best, aim);
  }

  function catchMarble(m: MarbleObj, angle: number): void {
    const id = m.view.id;
    m.life = 'eaten';
    m.t = 0;
    m.from.copy(m.group.position);
    own.chomp();
    audio.splash();
    audio.gulp();
    water.ripple(m.body.x, m.body.z, 0.14);
    water.splash(m.group.position, tier === 'high' ? 30 : 12, 1.1);
    fx.burst(m.group.position, m.view.color, tier === 'high' ? 22 : 10);
    if (!reducedMotion) {
      shake = SHAKE_S;
      nudge.set(m.body.x, 0, m.body.z).sub(camPos).normalize();
    }
    pending.add(id);
    updateBelly();
    let settled = false;
    const settle = (ok: boolean) => {
      if (settled || destroyed) return;
      settled = true;
      pending.delete(id);
      if (ok) {
        caught.add(id);
        removeMarble(m);
      } else {
        spitOut(m);
        audio.pop();
      }
      updateBelly();
    };
    options.onCatch(id, angle).then(settle, () => settle(false));
  }

  function spitOut(m: MarbleObj, from: Hippo = own): void {
    from.mouthWorld(mouth);
    const d = Math.hypot(mouth.x, mouth.z) || 1;
    const max = POND_R - m.body.r - 0.1;
    const k = d > max ? max / d : 1;
    Object.assign(m.body, {
      x: mouth.x * k,
      z: mouth.z * k,
      vx: (-mouth.x / d) * 4 + (Math.random() - 0.5) * 2,
      vz: (-mouth.z / d) * 4,
    });
    m.group.visible = true;
    m.life = 'pop';
    m.t = 0;
    m.y = 1.2;
    m.vy = 6;
    water.ripple(m.body.x, m.body.z, 0.09);
    water.splash(m.group.position.set(m.body.x, m.body.r, m.body.z), 6, 0.6);
    if (lastState && !lastState.marbles.some((v) => v.id === m.view.id)) {
      m.life = 'leave';
      m.t = 0;
    }
  }

  // ---- Auto FPS Tiering ----
  let autoTier = true;
  let measure = { start: -1, frames: 0 };

  function applyTier(t: Tier): void {
    tier = t;
    mats.tier = t;
    const dprCap = t === 'low' ? 1.5 : t === 'medium' ? 1.75 : 2;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
    renderer.shadowMap.enabled = t === 'high';
    stage.setTier(t);
    water.setMode(t === 'high' ? 'full' : t === 'medium' ? 'ripples' : 'flat');
    fx.setTier(t === 'high', t !== 'low');
    for (const m of marbles.values()) m.restyle(mats);
    scene.traverse((o: Object3D) => {
      if (o.name === 'blob') o.visible = t === 'medium';
      const mat = (o as Mesh).material as Material | Material[] | undefined;
      if (mat) for (const x of Array.isArray(mat) ? mat : [mat]) x.needsUpdate = true;
    });
    resize();
  }

  function measureTier(now: number): void {
    if (!autoTier) return;
    if (options.isPausedForAutoTier?.()) {
      measure = { start: -1, frames: 0 };
      return;
    }
    if (measure.start < 0) {
      measure = { start: now, frames: 0 };
      return;
    }
    measure.frames++;
    const span = now - measure.start;
    if (span < (tier === 'high' ? 2000 : 1200)) return;
    const fps = (measure.frames * 1000) / span;
    if (fps >= 30 || tier === 'low') {
      autoTier = false;
      options.onTier?.(tier);
      return;
    }
    applyTier(tier === 'high' ? 'medium' : 'low');
    measure = { start: -1, frames: 0 };
  }

  // ---- Camera & Sizing ----
  let cssW = 1;
  let cssH = 1;
  let pxToWorld = 0.01;
  const probe = new Vector3();
  const camPos = new Vector3();
  const out = (x: number, y: number, z: number, m = 0.97) => {
    probe.set(x, y, z).project(camera);
    return Math.abs(probe.x) > m || Math.abs(probe.y) > m;
  };

  function fits(): boolean {
    camera.updateMatrixWorld(true);
    const R = LIP_OUT;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      if (out(Math.sin(a) * R, 0.5, Math.cos(a) * R)) return false;
    }
    for (const o of others.values()) {
      const p = o.hippo.root.position;
      const d = Math.hypot(p.x, p.z) || 1;
      const ux = p.x / d;
      const uz = p.z / d;
      const k = OTHER_SIZE;
      if (
        out(p.x + ux * 3.1 * k, 1, p.z + uz * 3.1 * k)
        || out(p.x - uz * 1.5 * k, 1, p.z + ux * 1.5 * k)
        || out(p.x + uz * 1.5 * k, 1, p.z - ux * 1.5 * k)
      ) return false;
      if (out(p.x + ux * 1.6 * k, 3.6 * k, p.z + uz * 1.6 * k, 0.92)) return false;
    }
    if (out(0, 0, seatOwn + 3.3, 0.98) || out(0, 2.6, seatOwn + 3.4, 0.98)) return false;
    return !out(0, 3, -(POND_R + 1.5), 0.98);
  }

  function resize(): void {
    cssW = Math.max(1, container.clientWidth);
    cssH = Math.max(1, container.clientHeight);
    seatOthers();
    renderer.setSize(cssW, cssH, false);
    camera.aspect = cssW / cssH;
    camera.updateProjectionMatrix();
    let lo = 10;
    let hi = 300;
    for (let i = 0; i < 24; i++) {
      const d = (lo + hi) / 2;
      camera.position.set(0, Math.cos(TILT) * d, Math.sin(TILT) * d).add(TARGET);
      camera.lookAt(TARGET);
      if (fits()) hi = d;
      else lo = d;
    }
    camera.position.set(0, Math.cos(TILT) * hi, Math.sin(TILT) * hi).add(TARGET);
    camera.lookAt(TARGET);
    camPos.copy(camera.position);
    camera.far = hi + 60;
    camera.updateProjectionMatrix();
    pxToWorld = (2 * Math.tan((camera.fov * Math.PI) / 360)) / cssH;
  }

  const ro = new ResizeObserver(resize);
  ro.observe(container);

  // ---- Main Loop ----
  let calm = false;
  let filterCategory: string | null = null;
  let shake = 0;
  const SHAKE_S = 0.45;
  const nudge = new Vector3();
  let raf = 0;
  let last = -1;
  let clock = 0;
  let stirIn = 1.5;
  let stirDir: 1 | -1 = 1;
  let destroyed = false;
  const bodies: Body[] = [];
  const order: MarbleObj[] = [];

  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const dt = last < 0 ? 1 / 60 : Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    measureTier(now);

    if (keys.left !== keys.right) aim = clampAim(aim + (keys.right ? 1 : -1) * AIM_SPEED * dt);
    own.aim = aim;
    own.update(dt, clock);
    for (const o of others.values()) o.hippo.update(dt, clock);
    checkCatch();

    const sdt = calm ? dt / 2 : dt;
    bodies.length = 0;
    for (const m of marbles.values()) if (m.life === 'roll' || m.life === 'drop' || m.life === 'pop') bodies.push(m.body);
    step(bodies, sdt, (speed) => audio.click(speed));
    stirIn -= sdt;
    if (stirIn <= 0) {
      stir(bodies, reducedMotion ? 0.8 : 1.5, stirDir);
      stirDir = Math.random() < 0.7 ? stirDir : ((-stirDir) as 1 | -1);
      stirIn = (reducedMotion ? 7 : 3.5) + Math.random() * 1.5;
    }

    for (const m of [...marbles.values()]) animateMarble(m, dt, sdt);
    wakes(dt);
    visitors(dt);
    for (const h of [own, ...[...others.values()].map((o) => o.hippo)]) {
      if (h.ext >= 0.95 && h.lastExt < 0.95) water.ripple(...h.mouthXZ(), 0.1);
      h.lastExt = h.ext;
    }
    water.update(dt, clock);
    fx.update(dt);
    mats.halo().opacity = 0.7 + 0.3 * Math.sin(clock * 4);
    layoutLabels(dt);

    if (shake > 0) {
      shake = Math.max(0, shake - dt);
      const k = SHAKE_S - shake;
      camera.position.copy(camPos).addScaledVector(nudge, Math.sin(k * 28) * Math.exp(-k * 9) * 0.9);
    } else {
      camera.position.copy(camPos);
    }
    renderer.render(scene, camera);
  }

  let wakeBudget = 0;
  function wakes(dt: number): void {
    wakeBudget = Math.min(2, wakeBudget + dt * 7);
    for (const m of marbles.values()) {
      if (wakeBudget < 1) return;
      if (m.life !== 'roll' || Math.random() > 0.05) continue;
      const sp = Math.hypot(m.body.vx, m.body.vz);
      if (sp < 0.8) continue;
      water.ripple(m.body.x, m.body.z, Math.min(0.06, sp * 0.018));
      wakeBudget--;
    }
  }

  function animateMarble(m: MarbleObj, dt: number, sdt: number): void {
    const r = m.body.r;
    m.t += dt;
    if (m.life === 'drop' || m.life === 'pop') {
      m.vy -= GRAVITY * dt;
      m.y += m.vy * dt;
      if (m.y <= r) {
        m.y = r;
        if (m.vy < -6) {
          water.ripple(m.body.x, m.body.z, Math.min(0.1, -m.vy * 0.006));
          if (tier !== 'low') water.splash(m.group.position.set(m.body.x, r, m.body.z), tier === 'high' ? 5 : 2, 0.5);
        }
        m.vy = Math.abs(m.vy) > 2 ? -m.vy * 0.35 : 0;
        if (m.vy === 0) m.life = 'roll';
      }
      m.roll.scale.setScalar(m.life === 'pop' ? Math.min(1, 0.4 + m.t * 3) : 1);
    } else if (m.life === 'roll') {
      const targetScale = filterCategory && m.view.category !== filterCategory ? 0.8 : 1;
      const cur = m.roll.scale.x;
      m.roll.scale.setScalar(cur + (targetScale - cur) * Math.min(1, dt * 6));
    } else if (m.life === 'leave') {
      const k = Math.max(0, 1 - m.t / 0.5);
      m.roll.scale.setScalar(k);
      m.y = r * k;
      if (k === 0) return removeMarble(m);
    } else if (m.life === 'eaten') {
      const k = Math.min(1, m.t / 0.2);
      (visiting.get(m) ?? own).mouthWorld(mouth);
      m.group.position.lerpVectors(m.from, mouth, k * k * (3 - 2 * k));
      m.group.position.y += Math.sin(k * Math.PI) * 1.1;
      m.roll.scale.setScalar(1 - 0.6 * k);
      m.caustic.visible = false;
      if (k === 1) m.group.visible = false;
      return;
    }
    m.spin(sdt);
    m.group.position.set(m.body.x, m.y, m.body.z);
    m.blob.position.y = 0.03 - m.y;
    m.caustic.position.y = 0.02 - m.y;
    m.halo?.position.setY(WATER_Y + 0.02 - m.y);
  }

  const seg = { ax: 0, az: 0, bx: 0, bz: 0 };
  const rects: number[][] = [];
  const scr = new Vector3();

  function layoutLabels(dt: number): void {
    const dirX = Math.sin(aim);
    const dirZ = -Math.cos(aim);
    seg.ax = dirX * 1.4;
    seg.az = seatOwn + 0.2 + dirZ * 1.4;
    seg.bx = seg.ax + dirX * (LUNGE_DIST + 2);
    seg.bz = seg.az + dirZ * (LUNGE_DIST + 2);
    order.length = 0;
    for (const m of marbles.values()) {
      if (m.life === 'roll' || m.life === 'drop' || m.life === 'pop') {
        m.aimDist = segDist(m.body.x, m.body.z);
        order.push(m);
      } else m.wantOpacity = 0;
    }
    order.sort((a, b) => a.aimDist - b.aimDist);
    rects.length = 0;
    hippoRect(own, OWN_BOX);
    for (const o of others.values()) hippoRect(o.hippo, OTHER_BOX);
    const hippoRects = rects.length;
    let hoverHit: PondHover | null = null;
    let hoverDist = Infinity;

    order.forEach((m, rank) => {
      const d = m.aimDist;
      scr.copy(m.group.position).project(camera);
      const sx = ((scr.x + 1) / 2) * cssW;
      const sy = ((1 - scr.y) / 2) * cssH;
      const dist = camera.position.distanceTo(m.group.position);
      const rPx = m.body.r / (dist * pxToWorld);
      if (hoverPt && !drag) {
        const pd = Math.hypot(hoverPt.x - sx, hoverPt.y - sy);
        if (pd <= Math.max(16, rPx * 1.25) && pd < hoverDist) {
          hoverDist = pd;
          hoverHit = { marble: m.view, x: sx, y: sy, rPx, held: false };
        }
      }
      const tryMode = (mode: number) => {
        const h = labelPx(mode);
        const w = h * (mode === 2 ? 1 : m.labelTexFor(mode).aspect);
        const shift = Math.max(0, 4 - (sx - w / 2)) - Math.max(0, sx + w / 2 - (cssW - 4));
        const r = [sx + shift - w / 2 - 2, sy - rPx * LABEL_LIFT - 2 - h - 2, sx + shift + w / 2 + 2, sy - rPx * LABEL_LIFT];
        for (let i = 0; i < rects.length; i++) {
          const o = rects[i];
          if (i < hippoRects && mode === 2) continue;
          if (r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]) return false;
        }
        rects.push(r);
        m.shiftPx = shift;
        return true;
      };
      const dimmed = !!filterCategory && m.view.category !== filterCategory;
      if (!dimmed && rank < 3 && d < 4.5 && tryMode(0)) set(m, 0, 0.96);
      else if (tryMode(2)) set(m, 2, dimmed ? 0.2 : d < 6 ? 0.95 : 0.8);
      else set(m, 2, dimmed ? 0.12 : 0.28);
    });

    if (hoverPt && !drag && options.onHover) {
      for (const m of heldShown.values()) {
        scr.copy(m.group.position).project(camera);
        const sx = ((scr.x + 1) / 2) * cssW;
        const sy = ((1 - scr.y) / 2) * cssH;
        const rPx = (m.body.r * 0.8) / (camera.position.distanceTo(m.group.position) * pxToWorld);
        const pd = Math.hypot(hoverPt.x - sx, hoverPt.y - sy);
        if (pd <= Math.max(15, rPx * 1.3) && pd < hoverDist) {
          hoverDist = pd;
          hoverHit = { marble: m.view, x: sx, y: sy, rPx, held: true };
        }
      }
      if (hoverHit) {
        const hit = hoverHit as PondHover;
        canvas.style.cursor = 'pointer';
        hoverShownId = hit.marble.id;
        options.onHover(hit);
      } else if (hoverShownId !== null) {
        canvas.style.cursor = '';
        hoverShownId = null;
        options.onHover(null);
      }
    }

    for (const m of marbles.values()) m.placeLabel(camera, pxToWorld, dt);
    for (const o of others.values()) {
      const h = 20 * camera.position.distanceTo(o.hippo.root.position) * pxToWorld;
      o.name.scale.set((h * o.aspect) / OTHER_SIZE, h / OTHER_SIZE, 1);
    }
  }

  const OWN_BOX = [-1.6, 0, -1.6, 1.6, 2.4, 3.3];
  const OTHER_BOX = [-1.6, 0, -1.6, 1.6, 2.6, 3.3];
  const corner = new Vector3();
  const boxM = new Matrix4();

  function hippoRect(h: Hippo, b: number[]): void {
    const r = [Infinity, Infinity, -Infinity, -Infinity];
    h.root.updateMatrixWorld();
    boxM.copy(h.root.matrixWorld);
    for (let i = 0; i < 8; i++) {
      corner.set(b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]).applyMatrix4(boxM).project(camera);
      const x = ((corner.x + 1) / 2) * cssW;
      const y = ((1 - corner.y) / 2) * cssH;
      r[0] = Math.min(r[0], x);
      r[1] = Math.min(r[1], y);
      r[2] = Math.max(r[2], x);
      r[3] = Math.max(r[3], y);
    }
    rects.push(r);
    if (h.ext < 0.02) return;
    h.mouthWorld(corner);
    const k = (1.3 * h.size) / (camera.position.distanceTo(corner) * pxToWorld);
    corner.project(camera);
    const x = ((corner.x + 1) / 2) * cssW;
    const y = ((1 - corner.y) / 2) * cssH;
    rects.push([x - k, y - k, x + k, y + k]);
  }

  function set(m: MarbleObj, mode: number, opacity: number): void {
    m.wantMode = mode;
    m.wantOpacity = opacity;
  }

  function segDist(x: number, z: number): number {
    const vx = seg.bx - seg.ax;
    const vz = seg.bz - seg.az;
    const t = Math.max(0, Math.min(1, ((x - seg.ax) * vx + (z - seg.az) * vz) / (vx * vx + vz * vz)));
    return Math.hypot(x - seg.ax - vx * t, z - seg.az - vz * t);
  }

  const onVisibility = () => {
    cancelAnimationFrame(raf);
    if (document.hidden || destroyed) return;
    last = -1;
    if (autoTier) measure = { start: -1, frames: 0 };
    raf = requestAnimationFrame(frame);
  };
  document.addEventListener('visibilitychange', onVisibility);

  applyTier('high');
  onVisibility();

  return {
    setState,
    setTier(t) {
      autoTier = false;
      if (t !== tier) applyTier(t);
      options.onTier?.(t);
    },
    stir: bigStir,
    setCalm(c) {
      calm = c;
    },
    setMuted(m) {
      audio.setMuted(m);
    },
    setFilter(category) {
      filterCategory = category;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearHover();
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      ro.disconnect();
      for (const m of [...marbles.values()]) removeMarble(m);
      showHeld([]);
      own.dispose();
      for (const o of others.values()) {
        o.hippo.dispose();
        o.name.material.dispose();
      }
      scene.traverse((o: Object3D) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        for (const x of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) x.dispose();
      });
      mats.dispose();
      water.dispose();
      fx.dispose();
      stage.dispose();
      audio.destroy();
      disposeLabels();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
