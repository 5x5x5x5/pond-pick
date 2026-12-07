// Marbles as 2D circles on a round floor. Positions are local to each browser.

export const POND_R = 10;
export const MARBLE_R = 0.68;
export const SMALL_R = 0.5;

export interface Body {
  x: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
}

const FRICTION = 0.35; // per second, exponential
const MAX_SPEED = 7;
const E_BALL = 0.9;
const E_RIM = 0.75;

/** Advance all bodies by dt seconds. onHit gets the impact speed of each collision. */
export function step(bodies: Body[], dt: number, onHit: (speed: number) => void): void {
  const n = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / n;
  const damp = Math.exp(-FRICTION * h);
  for (let s = 0; s < n; s++) {
    for (const b of bodies) {
      b.vx *= damp;
      b.vz *= damp;
      const sp = Math.hypot(b.vx, b.vz);
      if (sp > MAX_SPEED) {
        b.vx *= MAX_SPEED / sp;
        b.vz *= MAX_SPEED / sp;
      }
      b.x += b.vx * h;
      b.z += b.vz * h;
    }
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        const rr = a.r + b.r;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const nz = dz / d;
        const ma = a.r * a.r * a.r;
        const mb = b.r * b.r * b.r;
        const overlap = rr - d;
        a.x += nx * overlap * (mb / (ma + mb));
        a.z += nz * overlap * (mb / (ma + mb));
        b.x -= nx * overlap * (ma / (ma + mb));
        b.z -= nz * overlap * (ma / (ma + mb));
        const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (vn >= 0) continue;
        const j2 = (-(1 + E_BALL) * vn) / (1 / ma + 1 / mb);
        a.vx += (j2 / ma) * nx;
        a.vz += (j2 / ma) * nz;
        b.vx -= (j2 / mb) * nx;
        b.vz -= (j2 / mb) * nz;
        onHit(-vn);
      }
    }
    for (const b of bodies) {
      const d = Math.hypot(b.x, b.z);
      const max = POND_R - b.r;
      if (d <= max) continue;
      const nx = b.x / d;
      const nz = b.z / d;
      b.x = nx * max;
      b.z = nz * max;
      const vn = b.vx * nx + b.vz * nz;
      if (vn > 0) {
        b.vx -= (1 + E_RIM) * vn * nx;
        b.vz -= (1 + E_RIM) * vn * nz;
        onHit(vn);
      }
    }
  }
}

/** A gentle swirl plus a random nudge, so the bowl stays lively. */
export function stir(bodies: Body[], strength: number, dir: 1 | -1): void {
  for (const b of bodies) {
    const d = Math.hypot(b.x, b.z) || 1;
    const swirl = strength * (0.4 + (0.6 * d) / POND_R);
    // Pull inward slightly so swirling does not empty the center.
    const pull = (strength * 0.7) / POND_R;
    b.vx += (-b.z / d) * swirl * dir + (Math.random() - 0.5) * strength - b.x * pull;
    b.vz += (b.x / d) * swirl * dir + (Math.random() - 0.5) * strength - b.z * pull;
  }
}

/** Pick an open spot for a newly dropped marble, or the least crowded of 24 candidates. */
export function freeSpot(bodies: Body[], r: number): { x: number; z: number } {
  let best = { x: 0, z: 0 };
  let bestGap = -Infinity;
  for (let t = 0; t < 24; t++) {
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * (POND_R - r - 0.2);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    let gap = Infinity;
    for (const b of bodies) gap = Math.min(gap, Math.hypot(b.x - x, b.z - z) - b.r - r);
    if (gap > 0.3) return { x, z };
    if (gap > bestGap) {
      bestGap = gap;
      best = { x, z };
    }
  }
  return best;
}
