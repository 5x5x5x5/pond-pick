// Procedural honey-oak table, glazed ceramic bowl with teal pinstripe, studio lighting & PMREM environment.
import {
  BufferAttribute,
  Color,
  DirectionalLight,
  HemisphereLight,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Vector2,
  type CanvasTexture,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { canvasTex } from './materials';
import { POND_R } from './physics';
import type { Tier } from './types';

export const LIP_OUT = POND_R + 0.95;
const TABLE = 320;
const PLANK_UNITS = 27;

function woodTexture(size: number): CanvasTexture {
  const t = canvasTex(size, size, (ctx) => {
    const n = 6;
    const h = size / n;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let p = 0; p < n; p++) {
      const y0 = p * h;
      const l = 40 + rnd() * 9;
      ctx.fillStyle = `hsl(${27 + rnd() * 6}, ${36 + rnd() * 10}%, ${l}%)`;
      ctx.fillRect(0, y0, size, h);
      for (let k = 0; k < 110; k++) {
        const y = y0 + rnd() * h;
        const f1 = 1 + Math.floor(rnd() * 3);
        const f2 = 3 + Math.floor(rnd() * 5);
        const a1 = rnd() * h * 0.12;
        const a2 = rnd() * h * 0.03;
        const ph = rnd() * 6.28;
        const dark = rnd() < 0.7;
        ctx.strokeStyle = dark ? `rgba(80, 40, 14, ${0.06 + rnd() * 0.16})` : `rgba(255, 215, 160, ${0.05 + rnd() * 0.1})`;
        ctx.lineWidth = k < 14 ? 5 + rnd() * 10 : 0.5 + rnd() * 1.2;
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const u = (x / size) * Math.PI * 2;
          const yy = Math.min(y0 + h - 2, Math.max(y0 + 2, y + Math.sin(u * f1 + ph) * a1 + Math.sin(u * f2 + ph * 2) * a2));
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      if (rnd() < 0.6) {
        const kx = size * (0.2 + rnd() * 0.6);
        const ky = y0 + h * (0.3 + rnd() * 0.4);
        for (let ring = 6; ring > 0; ring--) {
          ctx.strokeStyle = `rgba(90, 45, 15, ${0.1 + (6 - ring) * 0.04})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(kx, ky, ring * 4.5, ring * 1.8, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.fillStyle = 'rgba(60, 30, 10, 0.55)';
      ctx.fillRect(0, y0, size, 2);
      ctx.fillStyle = 'rgba(255, 230, 190, 0.18)';
      ctx.fillRect(0, y0 + 2, size, 1.5);
      ctx.fillStyle = 'rgba(60, 30, 10, 0.4)';
      ctx.fillRect(size * (0.1 + rnd() * 0.8), y0, 2, h);
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(TABLE / PLANK_UNITS, TABLE / PLANK_UNITS);
  return t;
}

function contactTexture(): CanvasTexture {
  return canvasTex(256, 256, (ctx) => {
    const R = POND_R + 4;
    const at = (r: number) => r / R;
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(45, 25, 10, 0.7)');
    g.addColorStop(at(POND_R + 0.6), 'rgba(45, 25, 10, 0.7)');
    g.addColorStop(at(POND_R + 1.1), 'rgba(45, 25, 10, 0.38)');
    g.addColorStop(at(POND_R + 2.2), 'rgba(45, 25, 10, 0.1)');
    g.addColorStop(1, 'rgba(45, 25, 10, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });
}

function bowlGeometry(): LatheGeometry {
  const pts: Vector2[] = [new Vector2(POND_R - 0.02, -0.02), new Vector2(POND_R, 0.2)];
  for (let i = 0; i <= 24; i++) {
    const a = Math.PI - (i / 24) * Math.PI * 1.25;
    pts.push(new Vector2(POND_R + 0.45 + Math.cos(a) * 0.48, 0.44 + Math.sin(a) * 0.3));
  }
  pts.push(new Vector2(POND_R + 0.8, 0.12), new Vector2(POND_R + 0.7, 0.03), new Vector2(POND_R + 0.55, 0.0));
  const g = new LatheGeometry(pts.reverse(), 180);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const teal = new Color('#2a6f7c');
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    const a = Math.atan2((p.getY(i) - 0.44) / 0.3, (r - POND_R - 0.45) / 0.48);
    const c = a > 0.5 && a < 0.85 ? teal : WHITE;
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  return g;
}
const WHITE = new Color(1, 1, 1);

export class Stage {
  readonly key: DirectionalLight;
  private fill: DirectionalLight;
  private hemi: HemisphereLight;
  private table: Mesh;
  private bowl: Mesh;
  private contact: Mesh;
  private glazeHigh = new MeshPhysicalMaterial({ color: '#efe2cc', roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06, vertexColors: true });
  private glazeLow = new MeshPhongMaterial({ color: '#f2e8d6', shininess: 70, specular: '#555048', vertexColors: true });

  constructor(
    private scene: Scene,
    renderer: WebGLRenderer,
    coarse: boolean,
  ) {
    renderer.setClearColor('#4a2e18');
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    scene.environmentIntensity = 0.5;
    room.dispose();
    pmrem.dispose();

    this.hemi = new HemisphereLight('#fff1dc', '#6e4a2c', 0.35);
    this.key = new DirectionalLight('#ffd29a', 2.5);
    this.key.position.set(-9, 22, 12);
    const s = this.key.shadow;
    s.camera.left = s.camera.bottom = -17;
    s.camera.right = s.camera.top = 17;
    s.camera.near = 5;
    s.camera.far = 60;
    s.radius = 6;
    s.bias = -0.0006;
    s.normalBias = 0.02;
    s.mapSize.setScalar(coarse ? 1024 : 2048);
    this.fill = new DirectionalLight('#b6cdf0', 0.7);
    this.fill.position.set(12, 9, -10);
    scene.add(this.key, this.fill, this.hemi);

    const wood = woodTexture(coarse ? 1024 : 2048);
    wood.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const tableMat = new MeshStandardMaterial({ map: wood, roughness: 0.62, metalness: 0 });
    tableMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vTableXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTableXZ = (modelMatrix * vec4(position, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vTableXZ;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
diffuseColor.rgb *= mix(1.0, 0.2, smoothstep(${(POND_R + 1).toFixed(1)}, ${(POND_R + 20).toFixed(1)}, length(vTableXZ - vec2(0.0, 1.5))));`,
        );
    };
    this.table = new Mesh(new PlaneGeometry(TABLE, TABLE), tableMat);
    this.table.rotation.x = -Math.PI / 2;
    this.table.position.y = -0.03;
    this.table.receiveShadow = true;

    this.contact = new Mesh(
      new PlaneGeometry(2 * (POND_R + 4), 2 * (POND_R + 4)).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false }),
    );
    this.contact.position.set(0.35, -0.02, -0.4);
    this.contact.renderOrder = -1;

    this.bowl = new Mesh(bowlGeometry(), this.glazeHigh);
    this.bowl.castShadow = this.bowl.receiveShadow = true;
    scene.add(this.table, this.contact, this.bowl);
  }

  setTier(t: Tier): void {
    this.key.castShadow = t === 'high';
    this.bowl.material = t === 'low' ? this.glazeLow : this.glazeHigh;
    this.hemi.intensity = t === 'low' ? 0.75 : 0.35;
  }

  dispose(): void {
    for (const m of [this.table, this.contact]) (m.material as MeshStandardMaterial).map?.dispose();
    this.glazeHigh.dispose();
    this.glazeLow.dispose();
    this.scene.environment?.dispose();
  }
}
