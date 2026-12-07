// Cached procedural materials keyed purely by visual finish, color, and quality tier.
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  MeshPhongMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Material,
} from 'three';
import type { MakeMaterial } from './hippo';
import type { MarbleFinish, Tier } from './types';

const CREAM = '#fffaf0';

export function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function stripes(color: string): CanvasTexture {
  const t = canvasTex(64, 8, (ctx) => {
    ctx.fillStyle = CREAM;
    ctx.fillRect(0, 0, 64, 8);
    ctx.fillStyle = color;
    for (let x = 0; x < 64; x += 16) ctx.fillRect(x, 0, 8, 8);
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(4, 1);
  return t;
}

function woven(color: string): CanvasTexture {
  const t = canvasTex(32, 16, (ctx) => {
    ctx.fillStyle = CREAM;
    ctx.fillRect(0, 0, 32, 16);
    ctx.fillStyle = color;
    for (let y = 0; y < 16; y += 8) {
      for (let x = 0; x < 32; x += 8) {
        if (((x + y) / 8) % 2 === 0) ctx.fillRect(x, y, 6, 6);
      }
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(6, 1);
  return t;
}

export function radial(inner: string, outer: string, mid?: [number, string]): CanvasTexture {
  return canvasTex(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, inner);
    if (mid) g.addColorStop(mid[0], mid[1]);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
}

export function withRim<T extends MeshStandardMaterial>(m: T, color: string, strength: number): T {
  const rim = new Color(color).multiplyScalar(strength);
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = { value: rim };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uRim * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);',
      );
  };
  m.customProgramCacheKey = () => 'rim';
  return m;
}

function glassify<T extends MeshStandardMaterial>(m: T, glow: Color, body: number, edge: number, glowK: number): T {
  m.transparent = true;
  m.depthWrite = false;
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlow = { value: glow };
    s.uniforms.uBody = { value: body };
    s.uniforms.uEdge = { value: edge };
    s.uniforms.uGlowK = { value: glowK };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uGlow;\nuniform float uBody, uEdge, uGlowK;')
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
float gNV = saturate(dot(normal, geometryViewDir));
float gF = pow(1.0 - gNV, 2.2);
vec3 gS = totalSpecular;
#ifdef USE_CLEARCOAT
gS += (clearcoatSpecularDirect + clearcoatSpecularIndirect) * material.clearcoat;
#endif
gS *= mix(vec3(1.0), uGlow / max(max(uGlow.r, uGlow.g), max(uGlow.b, 1e-3)), 0.5);
float gBack = 0.0;
#if NUM_DIR_LIGHTS > 0
gBack = pow(saturate(dot(normal, -directionalLights[0].direction) * 0.8 + 0.2), 3.0);
#endif
vec3 gBody = mix(max(outgoingLight - gS, 0.0), uGlow * 0.22, gF * 0.75);
float gA = mix(uBody, uEdge, gF);
vec3 gAdd = gS + uGlow * gBack * uGlowK + vec3(1.0, 0.97, 0.92) * pow(1.0 - gNV, 6.0) * 0.4;
#if NUM_DIR_LIGHTS > 0
float gRL = dot(reflect(-geometryViewDir, normal), directionalLights[0].direction);
gAdd += vec3(1.0, 0.96, 0.9) * (smoothstep(0.952, 0.975, gRL) * 3.0 + pow(saturate(gRL), 20.0) * 0.3);
#endif
float gOut = clamp(gA + dot(gAdd, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
gl_FragColor = vec4((gBody * gA + gAdd) / max(gOut, 1e-3), gOut);`,
      );
  };
  m.customProgramCacheKey = () => 'glass';
  return m;
}

export class Materials {
  private cache = new Map<string, Material>();
  tier: Tier = 'high';

  private get<T extends Material>(key: string, make: () => T): T {
    let m = this.cache.get(key) as T | undefined;
    if (!m) {
      m = make();
      this.cache.set(key, m);
    }
    return m;
  }

  /** Glass marble shell keyed by finish ('frosted' vs clear glass) and hex color. */
  shell(finish: MarbleFinish, color: string): Material {
    const frosted = finish === 'frosted';
    return this.get(`shell|${this.tier}|${frosted}|${color}`, () => {
      const c = new Color(color);
      if (this.tier === 'low') {
        return new MeshPhongMaterial({
          color: frosted ? c.clone().lerp(new Color('#ffffff'), 0.5) : c,
          shininess: frosted ? 10 : 120,
          specular: frosted ? '#3a3a3a' : '#ffffff',
        });
      }
      const tint = c.clone().lerp(new Color('#ffffff'), frosted ? 0.6 : 0);
      const glow = c.clone().multiplyScalar(frosted ? 0.5 : 1.3);
      const base = {
        color: tint,
        roughness: frosted ? 0.42 : 0.02,
        metalness: 0,
        envMapIntensity: frosted ? 0.8 : 1.1,
      } as const;
      const m = this.tier === 'high'
        ? new MeshPhysicalMaterial({ ...base, clearcoat: frosted ? 0.2 : 1, clearcoatRoughness: 0.02, ior: 1.5 })
        : new MeshStandardMaterial(base);
      return glassify(m, glow, frosted ? 0.7 : 0.4, frosted ? 0.92 : 0.9, frosted ? 0.4 : 1.2);
    });
  }

  /** Twisted cat's-eye core ribbon inside the glass sphere. */
  core(color: string): Material {
    return this.get(`core|${color}`, () => new MeshStandardMaterial({
      color,
      roughness: 0.35,
      emissive: color,
      emissiveIntensity: 0.3,
      side: DoubleSide,
    }));
  }

  /** Optional equatorial band: striped, metallic gold, or woven. */
  band(finish: MarbleFinish, color: string): Material | null {
    if (finish === 'gold') {
      return this.get('band|gold', () => new MeshStandardMaterial({
        color: '#e8b53a',
        metalness: 1,
        roughness: 0.18,
        emissive: '#5a3c00',
        emissiveIntensity: 0.35,
      }));
    }
    if (finish === 'woven') {
      return this.get(`band|woven|${color}`, () => new MeshStandardMaterial({ map: woven(color), roughness: 0.3 }));
    }
    if (finish === 'striped') {
      return this.get(`band|striped|${color}`, () => new MeshStandardMaterial({ map: stripes(color), roughness: 0.25 }));
    }
    return null;
  }

  caustic(color: string): MeshBasicMaterial {
    return this.get(`caustic|${color}`, () => new MeshBasicMaterial({
      map: this.causticTex(),
      color: new Color(color).lerp(new Color('#ffffff'), 0.2).multiplyScalar(2),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }));
  }

  private causticMap: CanvasTexture | null = null;
  private causticTex(): CanvasTexture {
    return (this.causticMap ??= radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)', [0.22, 'rgba(255,255,255,0.45)']));
  }

  halo(): MeshBasicMaterial {
    return this.get('halo', () => new MeshBasicMaterial({
      map: radial('rgba(255,170,60,1)', 'rgba(255,120,20,0)', [0.35, 'rgba(255,150,40,0.6)']),
      color: new Color(1.8, 1.5, 1.2),
      depthWrite: false,
      transparent: true,
      blending: AdditiveBlending,
    }));
  }

  blob(): MeshBasicMaterial {
    return this.get('blob', () => new MeshBasicMaterial({
      map: radial('rgba(30,40,40,0.5)', 'rgba(30,40,40,0)'),
      transparent: true,
      depthWrite: false,
    }));
  }

  hippo: MakeMaterial = (c, kind) => {
    if (kind === 'skin') return withRim(new MeshPhysicalMaterial({ color: c, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.55 }), '#ffe9cc', 0.28);
    if (kind === 'belly') return withRim(new MeshPhysicalMaterial({ color: c.clone().lerp(new Color('#fff4e6'), 0.5), roughness: 0.45, clearcoat: 0.6, envMapIntensity: 0.55 }), '#ffe9cc', 0.2);
    if (kind === 'mouth') return new MeshStandardMaterial({ color: '#d9617a', roughness: 0.45 });
    if (kind === 'tongue') return new MeshPhysicalMaterial({ color: '#f59aa8', roughness: 0.3, clearcoat: 0.6 });
    if (kind === 'cheek') return new MeshStandardMaterial({ color: c.clone().lerp(new Color('#ff7d8f'), 0.55), roughness: 0.6, transparent: true, opacity: 0.85 });
    if (kind === 'eye') return new MeshPhysicalMaterial({ color: '#fffdf8', roughness: 0.12, clearcoat: 1 });
    if (kind === 'shine') return new MeshBasicMaterial({ color: new Color(2.2, 2.2, 2.2) });
    return new MeshPhysicalMaterial({ color: '#1d1714', roughness: 0.15, clearcoat: 1 });
  };

  dispose(): void {
    this.causticMap?.dispose();
    this.causticMap = null;
    for (const m of this.cache.values()) {
      (m as MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
    this.cache.clear();
  }
}
