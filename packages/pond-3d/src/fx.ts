// Sparkle burst and star glint celebrations on marble catch.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  PointsMaterial,
  Sprite,
  SpriteMaterial,
  type Scene,
  type Vector3,
} from 'three';
import { canvasTex } from './materials';

const MAX = 64;

function starTexture(points: number) {
  return canvasTex(64, 64, (ctx) => {
    ctx.translate(32, 32);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.15, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-32, -32, 64, 64);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < points; i++) {
      ctx.rotate((Math.PI * 2) / points);
      ctx.beginPath();
      ctx.moveTo(-2.5, 0);
      ctx.lineTo(0, -31);
      ctx.lineTo(2.5, 0);
      ctx.fill();
    }
  });
}

export class Fx {
  private points: Points;
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private base = new Float32Array(MAX * 3);
  private next = 0;
  private glint: Sprite;
  private glintT = -1;
  private hdr = 1;
  private on = true;

  constructor(scene: Scene) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(MAX * 3).fill(-50), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(MAX * 3), 3));
    this.points = new Points(geo, new PointsMaterial({
      map: starTexture(4),
      size: 0.55,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.glint = new Sprite(new SpriteMaterial({
      map: starTexture(6),
      color: new Color(1.6, 1.5, 1.35),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }));
    this.glint.visible = false;
    this.glint.renderOrder = 5;
    scene.add(this.points, this.glint);
  }

  setTier(full: boolean, on: boolean): void {
    this.hdr = full ? 1.6 : 1.2;
    this.on = this.points.visible = on;
    if (!on) this.glint.visible = false;
  }

  burst(at: Vector3, color: string, count: number): void {
    if (!this.on) return;
    const pos = this.points.geometry.attributes.position as BufferAttribute;
    const c = new Color(color).lerp(new Color('#ffffff'), 0.35);
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (i + 1) % MAX;
      const a = Math.random() * Math.PI * 2;
      const s = 1.5 + Math.random() * 2.5;
      pos.setXYZ(i, at.x, at.y + 0.3, at.z);
      this.vel.set([Math.cos(a) * s, 3 + Math.random() * 3.5, Math.sin(a) * s], i * 3);
      const w = k % 3 === 0 ? new Color('#fff6e0') : c;
      this.base.set([w.r, w.g, w.b], i * 3);
      this.life[i] = 0.7 + Math.random() * 0.4;
    }
    this.glintT = 0;
    this.glint.position.set(at.x, at.y + 0.6, at.z);
    this.glint.visible = true;
  }

  update(dt: number): void {
    const pos = this.points.geometry.attributes.position as BufferAttribute;
    const col = this.points.geometry.attributes.color as BufferAttribute;
    let live = false;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      live = true;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 9 * dt;
      const k = Math.max(0, Math.min(1, this.life[i] * 2)) * this.hdr * (0.75 + 0.25 * Math.sin(this.life[i] * 40));
      col.setXYZ(i, this.base[i * 3] * k, this.base[i * 3 + 1] * k, this.base[i * 3 + 2] * k);
      if (this.life[i] <= 0) pos.setXYZ(i, 0, -50, 0);
      else pos.setXYZ(i, pos.getX(i) + this.vel[i * 3] * dt, pos.getY(i) + this.vel[i * 3 + 1] * dt, pos.getZ(i) + this.vel[i * 3 + 2] * dt);
    }
    if (live) pos.needsUpdate = col.needsUpdate = true;
    if (this.glintT >= 0) {
      this.glintT += dt;
      const g = this.glintT / 0.4;
      const s = Math.sin(Math.min(1, g) * Math.PI) * 2.2;
      this.glint.scale.setScalar(s);
      this.glint.material.rotation = g * 1.2;
      if (g >= 1) {
        this.glintT = -1;
        this.glint.visible = false;
      }
    }
  }

  dispose(): void {
    this.points.geometry.dispose();
    for (const m of [this.points.material as PointsMaterial, this.glint.material]) {
      m.map?.dispose();
      m.dispose();
    }
  }
}
