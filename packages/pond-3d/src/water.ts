// Shallow clear water surface with ripples, floor caustics, meniscus, and splash drop particles.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  RepeatWrapping,
  ShaderMaterial,
  Vector3,
  Vector4,
  type Scene,
} from 'three';
import { canvasTex } from './materials';
import { POND_R } from './physics';

export const WATER_Y = 0.34;
const MAX_RIPPLES = 32;
const MAX_DROPS = 96;
const R = POND_R.toFixed(2);

function floorTexture(): CanvasTexture {
  const t = canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#efe6d4';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      const v = Math.random();
      ctx.fillStyle = v < 0.5 ? `rgba(160, 130, 95, ${0.08 + Math.random() * 0.12})` : `rgba(255, 255, 250, ${0.2 + Math.random() * 0.3})`;
      ctx.beginPath();
      ctx.arc(Math.random() * 256, Math.random() * 256, 0.4 + Math.random() * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(6, 6);
  return t;
}

function flatTexture(): CanvasTexture {
  return canvasTex(256, 256, (ctx) => {
    const k = POND_R / (POND_R + 0.2);
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(24, 128, 140, 0.62)');
    g.addColorStop(0.6 * k, 'rgba(56, 170, 176, 0.42)');
    g.addColorStop(0.95 * k, 'rgba(140, 220, 214, 0.3)');
    g.addColorStop(0.985 * k, 'rgba(255, 255, 250, 0.75)');
    g.addColorStop(k, 'rgba(255, 255, 250, 0)');
    g.addColorStop(1, 'rgba(255, 255, 250, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });
}

function dropTexture(): CanvasTexture {
  return canvasTex(32, 32, (ctx) => {
    const g = ctx.createRadialGradient(13, 12, 0, 16, 16, 15);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(225,248,250,0.85)');
    g.addColorStop(1, 'rgba(200,240,245,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
  });
}

const RIPPLE_GLSL = /* glsl */ `
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform float uTime;
float rippleH(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 2.6) continue;
    float d = distance(p, r.xy);
    float front = age * 2.4;
    float x = d - front;
    h += r.w * exp(-age * 1.3) * exp(-x * x * 3.0) * sin(x * 9.0) / (1.0 + d * 0.6);
  }
  h += 0.010 * sin(p.x * 1.3 + uTime * 0.9) * sin(p.y * 1.1 - uTime * 0.7);
  h += 0.004 * sin(dot(p, vec2(2.7, 1.9)) + uTime * 1.7) + 0.003 * sin(dot(p, vec2(-3.1, 2.3)) - uTime * 2.1);
  return h;
}
`;

export class Water {
  readonly floor: Mesh;
  readonly surface: Mesh;
  private flatMat: MeshBasicMaterial;
  private rippleMat: ShaderMaterial;
  private floorMat: MeshStandardMaterial;
  private caustics = { value: 0 };
  private time = { value: 0 };
  private ripples: Vector4[] = Array.from({ length: MAX_RIPPLES }, () => new Vector4(0, 0, -99, 0));
  private next = 0;
  private drops: Points;
  private dropVel = new Float32Array(MAX_DROPS * 3);
  private dropLife = new Float32Array(MAX_DROPS);
  private nextDrop = 0;
  mode: 'full' | 'ripples' | 'flat' = 'full';

  constructor(scene: Scene, sun: Vector3) {
    this.floorMat = new MeshStandardMaterial({ map: floorTexture(), roughness: 0.55 });
    this.floorMat.onBeforeCompile = (shader) => {
      shader.uniforms.uCaustics = this.caustics;
      shader.uniforms.uTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vPondXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPondXZ = (modelMatrix * vec4(position, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec2 vPondXZ;
uniform float uCaustics;
uniform float uTime;
float caustic(vec2 uv, float t) {
  vec2 p = mod(uv * 6.2831, 6.2831) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
float rr = length(vPondXZ) / ${R};
diffuseColor.rgb *= mix(0.86, 1.04, smoothstep(0.1, 0.92, rr)) * mix(1.0, 0.82, smoothstep(0.96, 1.02, rr));`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
if (uCaustics > 0.5) {
  float edge = smoothstep(${R}, ${(POND_R - 1.2).toFixed(2)}, length(vPondXZ));
  float c1 = clamp(caustic(vPondXZ * 0.12, uTime * 0.42), 0.0, 1.0);
  float c2 = clamp(caustic(vPondXZ * 0.12 + vec2(0.012, 0.007), uTime * 0.42), 0.0, 1.0);
  totalEmissiveRadiance += (vec3(0.8, 1.0, 0.95) * smoothstep(0.08, 0.5, c1) + vec3(0.3, 0.16, 0.0) * smoothstep(0.08, 0.5, c2)) * 0.75 * edge;
}`,
        );
    };
    this.floor = new Mesh(new CircleGeometry(POND_R + 0.2, 72), this.floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;

    this.flatMat = new MeshBasicMaterial({ map: flatTexture(), transparent: true, depthWrite: false });
    this.rippleMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uRipples: { value: this.ripples },
        uTime: this.time,
        uSun: { value: sun.clone().normalize() },
        uDeep: { value: new Color('#0f7584') },
        uShallow: { value: new Color('#5fd0cb') },
        uSky: { value: new Color('#fff4e4') },
      },
      vertexShader: /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: /* glsl */ `
${RIPPLE_GLSL}
uniform vec3 uSun;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
varying vec3 vWorld;
void main() {
  vec2 p = vWorld.xz;
  float e = 0.06;
  float h = rippleH(p);
  vec3 n = normalize(vec3(-(rippleH(p + vec2(e, 0.0)) - h) / e, 1.0, -(rippleH(p + vec2(0.0, e)) - h) / e));
  vec3 v = normalize(cameraPosition - vWorld);
  float r = length(p);
  float depth = smoothstep(${R}, ${(POND_R * 0.1).toFixed(2)}, r);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 hlf = normalize(uSun + v);
  float spec = pow(max(dot(n, hlf), 0.0), 400.0) * 2.5 + pow(max(dot(n, hlf), 0.0), 60.0) * 0.12;
  float men = smoothstep(${(POND_R - 0.16).toFixed(2)}, ${(POND_R - 0.02).toFixed(2)}, r);
  float dark = smoothstep(${(POND_R - 0.55).toFixed(2)}, ${(POND_R - 0.2).toFixed(2)}, r) * (1.0 - men);
  float tilt = min(length(n.xz) * 6.0, 1.0);
  vec3 col = mix(uShallow, uDeep, depth);
  col = mix(col, uSky, clamp(fres * 1.2 + tilt * 0.3, 0.0, 0.6));
  col = mix(col, uDeep * 0.7, dark * 0.35);
  vec3 add = spec * vec3(1.0, 0.94, 0.82) + men * vec3(0.9, 0.98, 1.0) * 0.9;
  float a = mix(0.3, 0.72, depth) + fres * 0.4 + dark * 0.12 + tilt * 0.06;
  float edge = smoothstep(${(POND_R + 0.05).toFixed(2)}, ${(POND_R - 0.02).toFixed(2)}, r);
  float lum = dot(add, vec3(0.299, 0.587, 0.114));
  float outA = clamp(a + lum, 0.0, 1.0);
  gl_FragColor = vec4((col * a + add) / max(outA, 1e-3), outA * edge);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.surface = new Mesh(new CircleGeometry(POND_R + 0.2, 96), this.rippleMat);
    this.surface.rotation.x = -Math.PI / 2;
    this.surface.position.y = WATER_Y;
    this.surface.renderOrder = 2;

    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(MAX_DROPS * 3).fill(-50), 3));
    this.drops = new Points(geo, new PointsMaterial({
      map: dropTexture(),
      color: new Color(1.4, 1.5, 1.5),
      size: 0.28,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }));
    this.drops.frustumCulled = false;
    this.drops.renderOrder = 4;
    scene.add(this.floor, this.surface, this.drops);
  }

  setMode(mode: Water['mode']): void {
    this.mode = mode;
    this.surface.material = mode === 'flat' ? this.flatMat : this.rippleMat;
    this.caustics.value = mode === 'full' ? 1 : 0;
    this.drops.visible = mode !== 'flat';
  }

  ripple(x: number, z: number, amp: number): void {
    if (this.mode === 'flat') return;
    this.ripples[this.next].set(x, z, this.time.value, amp);
    this.next = (this.next + 1) % MAX_RIPPLES;
  }

  splash(at: Vector3, count: number, power = 1): void {
    if (this.mode === 'flat') return;
    const pos = this.drops.geometry.attributes.position as BufferAttribute;
    for (let k = 0; k < count; k++) {
      const i = this.nextDrop;
      this.nextDrop = (i + 1) % MAX_DROPS;
      const a = Math.random() * Math.PI * 2;
      const s = (1 + Math.random() * 2.5) * power;
      pos.setXYZ(i, at.x, WATER_Y + 0.1, at.z);
      this.dropVel.set([Math.cos(a) * s, (3 + Math.random() * 4) * power, Math.sin(a) * s], i * 3);
      this.dropLife[i] = 1;
    }
    pos.needsUpdate = true;
  }

  update(dt: number, t: number): void {
    this.time.value = t;
    const pos = this.drops.geometry.attributes.position as BufferAttribute;
    let live = false;
    for (let i = 0; i < MAX_DROPS; i++) {
      if (this.dropLife[i] <= 0) continue;
      live = true;
      this.dropVel[i * 3 + 1] -= 22 * dt;
      const y = pos.getY(i) + this.dropVel[i * 3 + 1] * dt;
      if (y < WATER_Y) {
        this.dropLife[i] = 0;
        pos.setXYZ(i, 0, -50, 0);
        continue;
      }
      pos.setXYZ(i, pos.getX(i) + this.dropVel[i * 3] * dt, y, pos.getZ(i) + this.dropVel[i * 3 + 2] * dt);
    }
    if (live) pos.needsUpdate = true;
  }

  dispose(): void {
    this.floorMat.map?.dispose();
    this.flatMat.map?.dispose();
    this.flatMat.dispose();
    this.rippleMat.dispose();
    this.drops.geometry.dispose();
    (this.drops.material as PointsMaterial).map?.dispose();
    (this.drops.material as PointsMaterial).dispose();
  }
}
