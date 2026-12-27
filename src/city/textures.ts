import * as THREE from 'three';

export interface CityTextures {
  asphalt: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  glassTowerA: THREE.CanvasTexture;
  glassTowerB: THREE.CanvasTexture;
  glassTowerEmissive: THREE.CanvasTexture;
  stuccoWarm: THREE.CanvasTexture;
  stuccoCream: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  muzzleFlash: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  disposeAll: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finishTex(
  canvas: HTMLCanvasElement,
  renderer: THREE.WebGLRenderer,
  srgb: boolean,
  rx = 1,
  ry = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

function makeGlassFacade(
  renderer: THREE.WebGLRenderer,
  baseHex: string,
  frameHex: string,
  tintHex: string,
  lit = false
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 18;
  const cw = 256 / cols;
  const rh = 512 / rows;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const px = col * cw + 3;
      const py = r * rh + 4;
      const w = cw - 6;
      const h = rh - 8;
      if (lit) {
        const rand = Math.sin(r * 19.3 + col * 41.7) * 43758.5453;
        const f = rand - Math.floor(rand);
        if (f > 0.72) {
          ctx.fillStyle = f > 0.9 ? '#ffdfb0' : '#b8d7f0';
          ctx.fillRect(px, py, w, h);
        } else {
          ctx.fillStyle = '#05070b';
          ctx.fillRect(px, py, w, h);
        }
      } else {
        const g = ctx.createLinearGradient(px, py, px, py + h);
        g.addColorStop(0, tintHex);
        g.addColorStop(1, '#263442');
        ctx.fillStyle = g;
        ctx.fillRect(px, py, w, h);
        ctx.strokeStyle = frameHex;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px, py, w, h);
      }
    }
  }
  return finishTex(c, renderer, true, 1, 1);
}

function makeStuccoFacade(
  renderer: THREE.WebGLRenderer,
  wallHex: string,
  trimHex: string
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1800; i++) {
    const shade = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    ctx.fillStyle = shade;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }

  // Realistic Mediterranean/Californian window bays
  for (let r = 0; r < 3; r++) {
    for (let col = 0; col < 4; col++) {
      const px = 14 + col * 60;
      const py = 24 + r * 72;
      ctx.fillStyle = '#2d3b46';
      ctx.fillRect(px, py, 34, 42);
      ctx.strokeStyle = trimHex;
      ctx.lineWidth = 3;
      ctx.strokeRect(px, py, 34, 42);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(px + 2, py + 2, 12, 38);
    }
  }
  // Subtle storefront band along bottom
  ctx.fillStyle = trimHex;
  ctx.fillRect(0, 224, 256, 32);
  return finishTex(c, renderer, true, 1, 1);
}

export function createCityTextures(renderer: THREE.WebGLRenderer): CityTextures {
  const all: THREE.Texture[] = [];
  const reg = <T extends THREE.Texture>(t: T): T => {
    all.push(t);
    return t;
  };

  // Weathered realistic asphalt with aggregate grain & subtle tire wear
  const [ac, actx] = makeCanvas(512, 512);
  actx.fillStyle = '#33363b';
  actx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8500; i++) {
    const v = 38 + Math.floor(Math.random() * 34);
    actx.fillStyle = `rgba(${v},${v + 1},${v + 3},0.35)`;
    actx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const asphalt = reg(finishTex(ac, renderer, true, 12, 12));

  const [abc, abctx] = makeCanvas(256, 256);
  abctx.fillStyle = '#808080';
  abctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const l = 96 + Math.floor(Math.random() * 64);
    abctx.fillStyle = `rgb(${l},${l},${l})`;
    abctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const asphaltBump = reg(finishTex(abc, renderer, false, 12, 12));

  // Concrete sidewalk paving slabs
  const [sc, sctx] = makeCanvas(256, 256);
  sctx.fillStyle = '#b4b0a5';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const v = 160 + Math.floor(Math.random() * 35);
    sctx.fillStyle = `rgba(${v},${v - 2},${v - 6},0.28)`;
    sctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  sctx.strokeStyle = 'rgba(72,68,62,0.42)';
  sctx.lineWidth = 2;
  for (let p = 0; p < 256; p += 64) {
    sctx.beginPath();
    sctx.moveTo(p, 0);
    sctx.lineTo(p, 256);
    sctx.moveTo(0, p);
    sctx.lineTo(256, p);
    sctx.stroke();
  }
  const sidewalk = reg(finishTex(sc, renderer, true, 4, 4));

  const glassTowerA = reg(makeGlassFacade(renderer, '#4c5966', '#28313a', '#6d93b0', false));
  const glassTowerB = reg(makeGlassFacade(renderer, '#5c5852', '#332f2a', '#9e8e7c', false));
  const glassTowerEmissive = reg(makeGlassFacade(renderer, '#000000', '#000000', '#000000', true));
  const stuccoWarm = reg(makeStuccoFacade(renderer, '#cfc1ab', '#8b7e6b'));
  const stuccoCream = reg(makeStuccoFacade(renderer, '#d8d2c6', '#697278'));

  // Beach sand
  const [sndc, sndctx] = makeCanvas(256, 256);
  sndctx.fillStyle = '#cfba8e';
  sndctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const v = 185 + Math.floor(Math.random() * 42);
    sndctx.fillStyle = `rgba(${v},${v - 18},${v - 48},0.28)`;
    sndctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const sand = reg(finishTex(sndc, renderer, true, 8, 8));

  // Park grass
  const [grc, grctx] = makeCanvas(256, 256);
  grctx.fillStyle = '#536f41';
  grctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3600; i++) {
    grctx.fillStyle = Math.random() > 0.5 ? 'rgba(65,92,48,0.34)' : 'rgba(104,124,68,0.28)';
    grctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 4);
  }
  const grass = reg(finishTex(grc, renderer, true, 6, 6));

  // Pier wood planks
  const [wc, wctx] = makeCanvas(256, 256);
  wctx.fillStyle = '#8b6d4f';
  wctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 24) {
    wctx.fillStyle = y % 48 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,230,200,0.06)';
    wctx.fillRect(0, y, 256, 22);
    wctx.fillStyle = '#4c3825';
    wctx.fillRect(0, y + 22, 256, 2);
  }
  const wood = reg(finishTex(wc, renderer, true, 4, 4));

  // Soft radial contact shadow
  const [shc, shctx] = makeCanvas(128, 128);
  const shg = shctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  shg.addColorStop(0, 'rgba(6,8,12,0.72)');
  shg.addColorStop(0.6, 'rgba(6,8,12,0.32)');
  shg.addColorStop(1, 'rgba(6,8,12,0)');
  shctx.fillStyle = shg;
  shctx.fillRect(0, 0, 128, 128);
  const contactShadow = reg(finishTex(shc, renderer, true, 1, 1));
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  // Muzzle flash
  const [mc, mctx] = makeCanvas(128, 128);
  const mg = mctx.createRadialGradient(64, 64, 4, 64, 64, 58);
  mg.addColorStop(0, 'rgba(255,248,220,1)');
  mg.addColorStop(0.4, 'rgba(255,176,78,0.85)');
  mg.addColorStop(1, 'rgba(255,90,20,0)');
  mctx.fillStyle = mg;
  mctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = i % 2 === 0 ? 56 : 20;
    const px = 64 + Math.cos(a) * r;
    const py = 64 + Math.sin(a) * r;
    if (i === 0) mctx.moveTo(px, py);
    else mctx.lineTo(px, py);
  }
  mctx.closePath();
  mctx.fill();
  const muzzleFlash = reg(finishTex(mc, renderer, true, 1, 1));
  muzzleFlash.wrapS = THREE.ClampToEdgeWrapping;
  muzzleFlash.wrapT = THREE.ClampToEdgeWrapping;

  // Smoke/dust puff
  const [smc, smctx] = makeCanvas(128, 128);
  const smg = smctx.createRadialGradient(64, 64, 8, 64, 64, 58);
  smg.addColorStop(0, 'rgba(225,222,216,0.75)');
  smg.addColorStop(0.55, 'rgba(180,176,168,0.36)');
  smg.addColorStop(1, 'rgba(150,148,144,0)');
  smctx.fillStyle = smg;
  smctx.fillRect(0, 0, 128, 128);
  const smokeSprite = reg(finishTex(smc, renderer, true, 1, 1));
  smokeSprite.wrapS = THREE.ClampToEdgeWrapping;
  smokeSprite.wrapT = THREE.ClampToEdgeWrapping;

  return {
    asphalt,
    asphaltBump,
    sidewalk,
    glassTowerA,
    glassTowerB,
    glassTowerEmissive,
    stuccoWarm,
    stuccoCream,
    sand,
    grass,
    wood,
    contactShadow,
    muzzleFlash,
    smokeSprite,
    disposeAll: () => all.forEach((t) => t.dispose()),
  };
}
