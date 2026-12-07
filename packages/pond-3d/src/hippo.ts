// Procedural rounded hippo built from spheres & capsules: stretchy neck, chomp, gulp bulge, blinking, ear twitch, sleeping zzz.
import {
  CanvasTexture,
  CapsuleGeometry,
  Color,
  Group,
  Mesh,
  Quaternion,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';

export const LUNGE_S = 0.25;
export const LUNGE_DIST = 5;
const NECK_REST = 0.7;
const MOUTH = new Vector3(0, 0, -0.8);

const sphere = new SphereGeometry(1, 32, 22);
const small = new SphereGeometry(1, 14, 10);
const capsule = new CapsuleGeometry(1, 1, 6, 16);
capsule.rotateX(Math.PI / 2);
const crease = new TorusGeometry(0.16, 0.022, 6, 18, Math.PI);
crease.rotateZ(Math.PI);

export type MakeMaterial = (
  color: Color,
  kind: 'skin' | 'belly' | 'mouth' | 'tongue' | 'cheek' | 'eye' | 'pupil' | 'shine',
) => Material;

const easeOut = (x: number) => 1 - (1 - x) * (1 - x);
const easeIn = (x: number) => x * x;

let zTex: CanvasTexture | null = null;
function zTexture(): CanvasTexture {
  if (zTex) return zTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.font = 'italic 800 54px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.95)';
  ctx.strokeText('z', 32, 30);
  ctx.fillStyle = '#3b4a6b';
  ctx.fillText('z', 32, 30);
  zTex = new CanvasTexture(c);
  zTex.colorSpace = SRGBColorSpace;
  return zTex;
}

export class Hippo {
  readonly root = new Group();
  readonly neck = new Group();
  private neckMesh: Mesh;
  private head = new Group();
  private upper = new Group();
  private lower = new Group();
  private body: Mesh;
  private belly: Mesh;
  private bulge: Mesh;
  private lids: Mesh[] = [];
  private creases: Mesh[] = [];
  private ears: Group[] = [];
  private zs: Sprite[] = [];
  private materials: Material[] = [];

  aim = 0;
  asleep = false;
  bellyCount = 0;
  ext = 0;
  lastExt = 0;
  private lungeT = -1;
  private chomped = false;
  private gulpT = -1;
  private bellyShown = 0;
  private phase = Math.random() * 10;
  private blinkIn = 1 + Math.random() * 3;
  private blinkT = -1;
  private twitchIn = 2 + Math.random() * 4;
  private twitchT = -1;
  private twitchEar = 0;

  constructor(
    readonly color: string,
    readonly size: number,
    make: MakeMaterial,
  ) {
    const c = new Color(color);
    const m = (kind: Parameters<MakeMaterial>[1]) => {
      const mat = make(c, kind);
      this.materials.push(mat);
      return mat;
    };
    const skin = m('skin');
    const pale = m('belly');
    const mouth = m('mouth');
    const tongue = m('tongue');
    const cheek = m('cheek');
    const eye = m('eye');
    const pupil = m('pupil');
    const shine = m('shine');
    const part = (geo: BufferGeometry, mat: Material, parent: Group, p: number[], s: number[] | number, shadow = true) => {
      const mesh = new Mesh(geo, mat);
      mesh.position.set(p[0], p[1], p[2]);
      if (typeof s === 'number') mesh.scale.setScalar(s);
      else mesh.scale.set(s[0], s[1], s[2]);
      mesh.castShadow = shadow;
      parent.add(mesh);
      return mesh;
    };

    const r = this.root;
    this.body = part(sphere, skin, r, [0, 1.08, 1.5], [1.4, 1.08, 1.6]);
    this.belly = part(sphere, pale, r, [0, 0.78, 1.2], [1.08, 0.8, 1.1]);
    for (const x of [-0.85, 0.85]) {
      for (const z of [0.5, 2.45]) {
        part(capsule, skin, r, [x, 0.32, z], [0.34, 0.34, 0.3]).rotation.x = Math.PI / 2;
        part(small, pale, r, [x, 0.06, z - 0.18], [0.24, 0.08, 0.14], false);
      }
    }
    part(sphere, skin, r, [0, 1.3, 3.1], [0.16, 0.16, 0.22]);
    part(small, skin, r, [0, 1.42, 3.24], [0.09, 0.12, 0.09]);

    this.neck.position.set(0, 1.3, 0.2);
    r.add(this.neck);
    this.neckMesh = part(capsule, skin, this.neck, [0, 0, -NECK_REST / 2], [0.5, 0.5, 0.5]);
    this.bulge = part(sphere, skin, this.neck, [0, 0, 0], [0.62, 0.62, 0.62]);
    this.bulge.visible = false;
    this.neck.add(this.head);

    const h = this.head;
    part(sphere, skin, h, [0, 0.36, 0.12], [0.8, 0.66, 0.76]);
    const look = new Vector3(0, 0.62, -0.78).normalize();
    const face = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), look);
    const glint = new Vector3(-0.45, 0.85, -0.3).normalize();
    for (const s of [-1, 1]) {
      const e = new Vector3(s * 0.34, 0.88, -0.02);
      part(sphere, skin, h, [e.x, e.y - 0.08, e.z + 0.06], 0.31);
      part(sphere, eye, h, [e.x, e.y, e.z], 0.275);
      part(sphere, pupil, h, [e.x + look.x * 0.19, e.y + look.y * 0.19, e.z + look.z * 0.19], [0.16, 0.17, 0.1], false).quaternion.copy(face);
      part(small, shine, h, [e.x + glint.x * 0.26 + s * 0.02, e.y + glint.y * 0.26, e.z + glint.z * 0.26], 0.055, false);
      const lid = part(sphere, skin, h, [e.x, e.y, e.z], 0.29, false);
      this.lids.push(lid);
      const cr = part(crease, pupil, h, [e.x + look.x * 0.22, e.y + look.y * 0.22, e.z + look.z * 0.22], 1.1, false);
      cr.quaternion.copy(face);
      this.creases.push(cr);
      const ear = new Group();
      ear.position.set(s * 0.46, 0.92, 0.42);
      ear.rotation.z = s * -0.35;
      h.add(ear);
      part(sphere, skin, ear, [0, 0.12, 0], [0.13, 0.18, 0.09]);
      part(small, mouth, ear, [0, 0.13, -0.05], [0.07, 0.11, 0.05], false);
      this.ears.push(ear);
    }

    this.upper.position.set(0, 0.12, -0.15);
    this.lower.position.set(0, 0.0, -0.15);
    h.add(this.upper, this.lower);
    part(sphere, skin, this.upper, [0, 0.02, -0.52], [0.86, 0.42, 0.7]);
    part(sphere, mouth, this.upper, [0, -0.14, -0.5], [0.7, 0.2, 0.56], false);
    for (const s of [-1, 1]) {
      part(sphere, skin, this.upper, [s * 0.25, 0.28, -0.9], [0.17, 0.14, 0.15]);
      part(small, pupil, this.upper, [s * 0.26, 0.4, -0.95], [0.055, 0.035, 0.07], false);
      part(small, cheek, this.upper, [s * 0.66, 0.02, -0.4], [0.16, 0.12, 0.16], false);
    }
    part(sphere, skin, this.lower, [0, -0.16, -0.45], [0.74, 0.26, 0.62]);
    part(sphere, mouth, this.lower, [0, 0.0, -0.46], [0.64, 0.13, 0.52], false);
    part(sphere, tongue, this.lower, [0, 0.07, -0.42], [0.38, 0.08, 0.32], false);

    for (let i = 0; i < 2; i++) {
      const z = new Sprite(new SpriteMaterial({ map: zTexture(), transparent: true, depthWrite: false }));
      this.materials.push(z.material);
      z.visible = false;
      this.neck.add(z);
      this.zs.push(z);
    }
    r.scale.setScalar(size);
  }

  lunge(): void {
    this.lungeT = 0;
    this.chomped = false;
  }

  get lunging(): boolean {
    return this.lungeT >= 0 && this.lungeT < LUNGE_S;
  }

  chomp(): void {
    this.chomped = true;
    this.gulpT = 0;
  }

  mouthWorld(out: Vector3): Vector3 {
    this.root.updateMatrixWorld(true);
    return this.head.localToWorld(out.copy(MOUTH));
  }

  mouthXZ(): [number, number] {
    this.mouthWorld(tmp);
    return [tmp.x, tmp.z];
  }

  update(dt: number, t: number): void {
    let open = 0;
    let stretch = 0;
    if (this.lungeT >= 0) {
      this.lungeT += dt;
      const p = this.lungeT / LUNGE_S;
      if (p < 0.4) {
        this.ext = easeOut(p / 0.4);
        stretch = 1 - p / 0.4;
      } else if (p < 0.6) this.ext = 1;
      else if (p < 1) this.ext = 1 - easeIn((p - 0.6) / 0.4);
      else {
        this.ext = 0;
        if (p > 1.8) this.lungeT = -1;
      }
      open = this.chomped || p > 0.8 ? 0 : Math.min(1, p * 4);
    }
    const p = this.lungeT >= 0 ? this.lungeT / LUNGE_S : 2;
    const squash = p >= 0.4 && p < 1.8 ? Math.sin(Math.min(1, (p - 0.4) / 0.6) * Math.PI) * 0.18 * Math.exp(-(p - 0.4)) : 0;
    const len = NECK_REST + this.ext * LUNGE_DIST;
    const thin = 1 / Math.sqrt(len / NECK_REST);
    this.neckMesh.position.z = -len / 2;
    this.neckMesh.scale.set(0.5 * Math.max(0.55, thin), 0.5 * Math.max(0.55, thin), len / 2 + 0.25);
    this.head.position.set(0, -this.ext * 0.35, -len);

    let bounce = 0;
    let gulp = 0;
    if (this.gulpT >= 0) {
      this.gulpT += dt;
      const g = this.gulpT / 0.45;
      gulp = g < 0.35 ? Math.sin((g / 0.35) * Math.PI) : 0;
      this.bulge.visible = g < 1 && this.ext < 0.3;
      this.bulge.position.set(0, 0, -len * (1 - g));
      if (g > 0.8) bounce = Math.sin(Math.min(1, (g - 0.8) / 0.7) * Math.PI) * 0.12;
      if (g > 1.5) this.gulpT = -1;
    }
    const sq = squash + gulp * 0.16;
    this.head.scale.set(1 - 0.12 * stretch + sq, 1 - 0.12 * stretch - sq * 0.8, 1 + 0.3 * stretch - sq * 0.6);
    this.upper.rotation.x = open * 0.8;
    this.lower.rotation.x = -open * 0.32;
    this.bellyShown += (Math.min(this.bellyCount, 3) - this.bellyShown) * Math.min(1, dt * 6);
    const b = 1 + 0.14 * this.bellyShown + bounce;
    this.belly.scale.set(1.08 * b, 0.8 * b, 1.1 * (1 + (b - 1) * 0.6));
    this.body.scale.set(1.4 * (1 + (b - 1) * 0.5), 1.08, 1.6);

    this.phase += dt;
    const breathe = Math.sin((this.phase * Math.PI * 2) / (this.asleep ? 4.5 : 2.2));
    const lunging = this.lungeT >= 0;
    this.body.scale.y = 1.08 * (1 + breathe * (this.asleep ? 0.045 : 0.015)) * (lunging && p < 0.4 ? 0.94 : 1);
    this.neck.rotation.y = -this.aim;
    this.neck.rotation.x = this.asleep ? -0.45 + breathe * 0.03 : lunging ? 0 : Math.sin(t * 1.3 + this.phase) * 0.04;

    this.blinkIn -= dt;
    if (this.blinkIn <= 0) {
      this.blinkT = 0;
      this.blinkIn = 2.5 + Math.random() * 4;
    }
    if (this.blinkT >= 0) this.blinkT = this.blinkT > 0.14 ? -1 : this.blinkT + dt;
    const shut = this.asleep || this.blinkT >= 0;
    for (const l of this.lids) l.visible = shut;
    for (const c of this.creases) c.visible = shut;

    this.twitchIn -= dt;
    if (this.twitchIn <= 0 && !this.asleep) {
      this.twitchT = 0;
      this.twitchEar = Math.random() < 0.5 ? 0 : 1;
      this.twitchIn = 3 + Math.random() * 5;
    }
    for (let i = 0; i < 2; i++) this.ears[i].rotation.x = 0;
    if (this.twitchT >= 0) {
      this.twitchT += dt;
      this.ears[this.twitchEar].rotation.x = Math.sin(this.twitchT * 45) * 0.45 * Math.max(0, 1 - this.twitchT / 0.35);
      if (this.twitchT > 0.35) this.twitchT = -1;
    }

    this.zs.forEach((z, i) => {
      z.visible = this.asleep;
      if (!this.asleep) return;
      const k = (this.phase * 0.32 + i * 0.5) % 1;
      z.position.set(0.5 + k * 0.7, 1.4 + k * 1.6, -0.9);
      z.scale.setScalar(0.9 + k * 0.6);
      z.material.opacity = Math.sin(k * Math.PI);
    });
  }

  dispose(): void {
    for (const m of this.materials) m.dispose();
  }
}

const tmp = new Vector3();
