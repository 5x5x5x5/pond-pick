// Procedural glass marble mesh + label sprite driven purely by MarbleVisual.
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { iconTexture, labelTexture, type LabelTex } from './labels';
import type { Materials } from './materials';
import { MARBLE_R, SMALL_R, type Body } from './physics';
import type { MarbleVisual } from './types';

const sphere = new SphereGeometry(1, 36, 24);
const torus = new TorusGeometry(1, 0.11, 10, 48);
const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const vanes = vaneGeometry();
export const LABEL_LIFT = 1.05;

function vaneGeometry(): BufferGeometry {
  const U = 24;
  const V = 6;
  const pos: number[] = [];
  const idx: number[] = [];
  const base = 0;
  for (let i = 0; i <= U; i++) {
    const y = (i / U) * 1.64 - 0.82;
    const half = Math.sqrt(Math.max(0, 1 - y * y)) * 0.74;
    const th = y * 1.9;
    for (let j = 0; j <= V; j++) {
      const v = ((j / V) * 2 - 1) * half;
      pos.push(Math.cos(th) * v, y, Math.sin(th) * v);
    }
  }
  for (let i = 0; i < U; i++) {
    for (let j = 0; j < V; j++) {
      const a = base + i * (V + 1) + j;
      idx.push(a, a + V + 1, a + 1, a + 1, a + V + 1, a + V + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export type Life = 'drop' | 'roll' | 'leave' | 'eaten' | 'pop';

export class MarbleObj {
  readonly body: Body;
  readonly group = new Group();
  readonly roll = new Group();
  readonly label: Sprite;
  private shell: Mesh;
  private core: Mesh;
  private band: Mesh | null = null;
  readonly halo: Mesh | null = null;
  readonly blob: Mesh;
  readonly caustic: Mesh;
  private full: LabelTex;
  private icon: LabelTex;
  life: Life = 'drop';
  t = 0;
  y = 0;
  vy = 0;
  mode = 0;
  wantMode = 0;
  wantOpacity = 1;
  px = labelPx(0);
  shiftPx = 0;
  aimDist = 0;
  from = new Vector3();

  constructor(
    public view: MarbleVisual,
    x: number,
    z: number,
    mats: Materials,
  ) {
    const r = view.size === 'small' ? SMALL_R : MARBLE_R;
    this.body = { x, z, vx: 0, vz: 0, r };
    this.shell = new Mesh(sphere, mats.shell(view.finish, view.color));
    this.shell.scale.setScalar(r);
    this.shell.castShadow = true;
    this.shell.renderOrder = 3;
    this.core = new Mesh(vanes, mats.core(view.color));
    this.core.scale.setScalar(r);
    this.roll.add(this.shell, this.core);
    const bandMat = mats.band(view.finish, view.color);
    if (bandMat) {
      this.band = new Mesh(torus, bandMat);
      this.band.scale.setScalar(r * 0.99);
      this.band.rotation.x = Math.random() * Math.PI;
      this.roll.add(this.band);
    }
    this.roll.quaternion.random();
    this.group.add(this.roll);
    if (view.urgent) {
      this.halo = new Mesh(plane, mats.halo());
      this.halo.scale.setScalar(r * 4);
      this.halo.renderOrder = 3;
      this.group.add(this.halo);
    }
    this.blob = new Mesh(plane, mats.blob());
    this.blob.scale.setScalar(r * 3);
    this.blob.position.set(r * 0.45, 0, -r * 0.6);
    this.caustic = new Mesh(plane, mats.caustic(view.color));
    this.caustic.scale.setScalar(r * 2.8);
    this.caustic.position.set(r * 0.7, 0, -r * 0.95);
    this.caustic.renderOrder = 1;
    this.group.add(this.blob, this.caustic);
    this.restyle(mats);

    this.full = labelTexture(view.icon, view.label, view.tag ?? '', view.color);
    this.icon = iconTexture(view.icon, view.color);
    this.label = new Sprite(new SpriteMaterial({ map: this.full.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.label.renderOrder = 10;
    this.group.add(this.label);
    this.y = 4 + Math.random() * 2;
    this.group.position.set(x, this.y, z);
  }

  restyle(mats: Materials): void {
    this.shell.material = mats.shell(this.view.finish, this.view.color);
    this.core.visible = mats.tier !== 'low';
    this.blob.visible = mats.tier === 'medium';
    this.caustic.visible = mats.tier !== 'low';
    const b = mats.band(this.view.finish, this.view.color);
    if (this.band && b) this.band.material = b;
  }

  get labelTex(): LabelTex {
    return this.labelTexFor(this.mode);
  }

  labelTexFor(mode: number): LabelTex {
    return mode === 2 ? this.icon : this.full;
  }

  spin(dt: number): void {
    const { vx, vz, r } = this.body;
    const sp = Math.hypot(vx, vz);
    if (sp < 1e-4) return;
    q.setFromAxisAngle(axis.set(vz / sp, 0, -vx / sp), (sp * dt) / r);
    this.roll.quaternion.premultiply(q);
  }

  placeLabel(camera: PerspectiveCamera, pxToWorld: number, dt: number): void {
    const mat = this.label.material;
    const swapTex = (this.wantMode === 2) !== (this.mode === 2);
    if (swapTex) {
      mat.opacity -= dt * 8;
      if (mat.opacity <= 0.02) {
        this.mode = this.wantMode;
        mat.map = this.labelTex.tex;
      }
    } else {
      this.mode = this.wantMode;
      mat.opacity += (this.wantOpacity - mat.opacity) * Math.min(1, dt * 10);
    }
    this.px += (labelPx(this.mode) - this.px) * Math.min(1, dt * 12);
    const d = camera.position.distanceTo(this.group.getWorldPosition(tmp));
    const h = this.px * d * pxToWorld;
    this.label.scale.set(h * this.labelTex.aspect, h, 1);
    const rPx = this.body.r / (d * pxToWorld);
    this.label.center.set(0.5 - this.shiftPx / (this.px * this.labelTex.aspect), -(rPx * LABEL_LIFT + 2) / this.px);
  }

  dispose(): void {
    this.label.material.dispose();
  }
}

export function labelPx(mode: number): number {
  return mode === 0 ? 25 : mode === 1 ? 20 : 22;
}

const q = new Quaternion();
const axis = new Vector3();
const tmp = new Vector3();
