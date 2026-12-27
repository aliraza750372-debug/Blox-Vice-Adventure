import * as THREE from 'three';
import type { VehicleKind } from './types';
import type { CityTextures } from './textures';

export interface VehicleRig {
  root: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Mesh[];
  frontSteerPivots: THREE.Group[];
  brakeMat: THREE.MeshStandardMaterial;
  paintMat: THREE.MeshPhysicalMaterial;
  sirenRed: THREE.MeshBasicMaterial | null;
  sirenBlue: THREE.MeshBasicMaterial | null;
  halfW: number;
  halfL: number;
  name: string;
  setBraking: (on: boolean) => void;
  setWheelMotion: (steer: number, spinDelta: number) => void;
  setSiren: (active: boolean, time: number) => void;
  dispose: () => void;
}

const VEHICLE_NAMES: Record<VehicleKind, string> = {
  coupe: 'Sol GT Coupe',
  suv: 'Monarch SUV',
  sedan: 'Pacific Sedan',
  patrol: 'Interceptor Patrol',
};

export function createVehicleRig(
  kind: VehicleKind,
  paintHex: string,
  textures: CityTextures,
  isSoftwareGl: boolean
): VehicleRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: kind === 'patrol' ? 0.55 : 0.72,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.32,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0d1520',
    metalness: 0.35,
    roughness: 0.05,
    clearcoat: 1.0,
    envMapIntensity: 1.4,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#1b1f25', roughness: 0.52, metalness: 0.35 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#141518', roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#d0d5dc', metalness: 0.92, roughness: 0.18 });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#f8fbff',
    emissive: '#e8f4ff',
    emissiveIntensity: 1.55,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: '#b81d38',
    emissive: '#a01028',
    emissiveIntensity: 0.95,
  });

  // Sculpted side-profile silhouette (+Z forward) with smooth bevels
  const profile = new THREE.Shape();
  let width = 1.72;
  let length = 4.4;
  let wheelRadius = 0.35;
  let wheelZFront = 1.36;
  let wheelZRear = -1.32;

  if (kind === 'coupe') {
    profile.moveTo(-2.15, 0.24);
    profile.lineTo(-2.22, 0.68);
    profile.lineTo(-1.98, 0.92);
    profile.lineTo(-1.12, 0.96);
    profile.lineTo(-0.42, 1.24);
    profile.lineTo(0.45, 1.22);
    profile.lineTo(1.26, 0.8);
    profile.lineTo(2.14, 0.62);
    profile.lineTo(2.26, 0.35);
    profile.lineTo(2.12, 0.22);
    profile.lineTo(-2.06, 0.22);
  } else if (kind === 'suv' || kind === 'patrol') {
    width = 1.88;
    length = 4.65;
    wheelRadius = 0.41;
    wheelZFront = 1.44;
    wheelZRear = -1.38;
    profile.moveTo(-2.28, 0.36);
    profile.lineTo(-2.34, 1.45);
    profile.lineTo(-1.98, 1.76);
    profile.lineTo(0.42, 1.78);
    profile.lineTo(1.12, 1.18);
    profile.lineTo(2.22, 1.06);
    profile.lineTo(2.34, 0.56);
    profile.lineTo(2.18, 0.36);
    profile.lineTo(-2.2, 0.36);
  } else {
    width = 1.76;
    length = 4.5;
    wheelRadius = 0.36;
    profile.moveTo(-2.2, 0.28);
    profile.lineTo(-2.26, 0.92);
    profile.lineTo(-1.42, 1.0);
    profile.lineTo(-0.88, 1.42);
    profile.lineTo(0.55, 1.42);
    profile.lineTo(1.16, 0.96);
    profile.lineTo(2.2, 0.82);
    profile.lineTo(2.28, 0.42);
    profile.lineTo(2.12, 0.28);
  }
  profile.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.08,
    bevelSegments: 3,
  });
  bodyGeo.translate(0, 0, -width * 0.5);
  bodyGeo.rotateY(-Math.PI / 2);
  const hull = new THREE.Mesh(bodyGeo, paintMat);
  hull.castShadow = !isSoftwareGl;
  hull.receiveShadow = !isSoftwareGl;
  body.add(hull);

  // Dark tinted cabin glass wrap
  const glassH = kind === 'suv' || kind === 'patrol' ? 0.52 : kind === 'coupe' ? 0.34 : 0.4;
  const glassY = kind === 'suv' || kind === 'patrol' ? 1.42 : kind === 'coupe' ? 1.08 : 1.18;
  const glassLen = kind === 'suv' || kind === 'patrol' ? 2.55 : 1.85;
  const glassZ = kind === 'suv' || kind === 'patrol' ? -0.45 : -0.14;
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, glassH, glassLen), glassMat);
  canopy.position.set(0, glassY, glassZ);
  body.add(canopy);

  // Front grille & splitter trim
  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.66, 0.22, 0.1), trimMat);
  grille.position.set(0, kind === 'suv' || kind === 'patrol' ? 0.72 : 0.46, length * 0.5 + 0.06);
  body.add(grille);

  // Rear GT spoiler on coupe
  if (kind === 'coupe') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.05, 0.3), trimMat);
    wing.position.set(0, 1.16, -2.02);
    const sL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.16), trimMat);
    sL.position.set(0.48, 1.02, -1.98);
    const sR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.16), trimMat);
    sR.position.set(-0.48, 1.02, -1.98);
    body.add(wing, sL, sR);
  }

  // Headlight & taillight bars
  const hlY = kind === 'suv' || kind === 'patrol' ? 0.94 : 0.66;
  const hlGeo = new THREE.BoxGeometry(0.44, 0.1, 0.1);
  const hlL = new THREE.Mesh(hlGeo, headMat);
  hlL.position.set(width * 0.36, hlY, length * 0.5 + 0.06);
  const hlR = new THREE.Mesh(hlGeo, headMat);
  hlR.position.set(-width * 0.36, hlY, length * 0.5 + 0.06);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.1, 0.08), brakeMat);
  tl.position.set(0, kind === 'suv' || kind === 'patrol' ? 1.14 : 0.76, -length * 0.5 - 0.06);
  body.add(hlL, hlR, tl);

  // Patrol flashing lightbar
  let sirenRed: THREE.MeshBasicMaterial | null = null;
  let sirenBlue: THREE.MeshBasicMaterial | null = null;
  if (kind === 'patrol') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.1, 0.28), trimMat);
    bar.position.set(0, 1.88, 0.15);
    sirenRed = new THREE.MeshBasicMaterial({ color: '#ff2b2b' });
    sirenBlue = new THREE.MeshBasicMaterial({ color: '#2b7fff' });
    const lr = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.22), sirenRed);
    lr.position.set(0.32, 1.94, 0.15);
    const lb = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.22), sirenBlue);
    lb.position.set(-0.32, 1.94, 0.15);
    body.add(bar, lr, lb);
  }

  // Wheels + multi-spoke rims
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.28, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.65, wheelRadius * 0.65, 0.3, 12);
  rimGeo.rotateZ(Math.PI / 2);

  const wheels: THREE.Mesh[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const xOff = width * 0.5 + 0.07;

  [
    [xOff, wheelZFront, true],
    [-xOff, wheelZFront, true],
    [xOff, wheelZRear, false],
    [-xOff, wheelZRear, false],
  ].forEach(([x, z, isFront]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x as number, wheelRadius, z as number);
    const w = new THREE.Mesh(tireGeo, tireMat);
    const r = new THREE.Mesh(rimGeo, rimMat);
    w.add(r);
    pivot.add(w);
    root.add(pivot);
    wheels.push(w);
    if (isFront) frontSteerPivots.push(pivot);
  });

  // Soft contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 1.1, length + 1.0).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    })
  );
  shadow.position.y = 0.04;
  root.add(shadow);

  return {
    root,
    body,
    wheels,
    frontSteerPivots,
    brakeMat,
    paintMat,
    sirenRed,
    sirenBlue,
    halfW: width * 0.5 + 0.22,
    halfL: length * 0.5 + 0.12,
    name: VEHICLE_NAMES[kind],
    setBraking: (on: boolean) => {
      brakeMat.emissiveIntensity = on ? 3.0 : 0.95;
    },
    setWheelMotion: (steer: number, spinDelta: number) => {
      for (const p of frontSteerPivots) p.rotation.y = steer;
      for (const w of wheels) w.rotation.x += spinDelta;
    },
    setSiren: (active: boolean, time: number) => {
      if (!sirenRed || !sirenBlue) return;
      if (!active) {
        sirenRed.color.set('#551111');
        sirenBlue.color.set('#112255');
        return;
      }
      const flip = Math.floor(time * 9) % 2 === 0;
      sirenRed.color.set(flip ? '#ff2b2b' : '#4a0c0c');
      sirenBlue.color.set(flip ? '#0c1c4a' : '#2b88ff');
    },
    dispose: () => {
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const m = o as THREE.Mesh;
          m.geometry.dispose();
          const mat = m.material;
          if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
          else mat.dispose();
        }
      });
    },
  };
}
