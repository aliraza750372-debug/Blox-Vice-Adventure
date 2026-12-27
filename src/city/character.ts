import * as THREE from 'three';
import type { WeaponId } from './types';
import type { CityTextures } from './textures';

export interface HumanoidRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponMount: THREE.Group;
  parachute: THREE.Group;
  muzzleFlashSprite: THREE.Sprite;
  nameSprite: THREE.Sprite;
  setWeapon: (w: WeaponId | null) => void;
  setParachute: (open: boolean) => void;
  animate: (params: {
    dt: number;
    moveSpeed: number;
    crouching: boolean;
    aiming: boolean;
    skydiving: boolean;
    chuteOpen: boolean;
    pitch: number;
    time: number;
    muzzleFlash: number;
    visible: boolean;
  }) => void;
  getMuzzleWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

function buildGun(id: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#24292f', roughness: 0.3, metalness: 0.85 });
  const poly = new THREE.MeshStandardMaterial({ color: '#393d3b', roughness: 0.72, metalness: 0.14 });
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.019, 0.021, id === 'sniper' ? 0.68 : id === 'smg' ? 0.24 : 0.42, 10).rotateX(Math.PI / 2),
    metal
  );
  barrel.position.set(0, 0.025, id === 'sniper' ? 0.62 : 0.44);
  const rec = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.115, id === 'sniper' ? 0.56 : 0.42), metal);
  rec.position.set(0, 0, 0.18);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.11, 0.22), poly);
  stock.position.set(0, -0.01, -0.1);
  g.add(barrel, rec, stock);
  if (id === 'sniper') {
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.03, 0.28, 12).rotateX(Math.PI / 2), metal);
    scope.position.set(0, 0.095, 0.24);
    g.add(scope);
  }
  if (id === 'rifle' || id === 'smg') {
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.18, 0.068), poly);
    mag.position.set(0, -0.11, 0.26);
    mag.rotation.x = 0.2;
    g.add(mag);
  }
  return g;
}

function makeLabelTex(name: string, colorHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 56;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(10,14,20,0.74)';
  ctx.fillRect(32, 12, 192, 32);
  ctx.fillStyle = colorHex;
  ctx.fillRect(32, 12, 7, 32);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 12), 132, 28);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Smooth anatomical humanoid using CapsuleGeometry / SphereGeometry (NO Roblox cubes!)
export function createHumanoidRig(
  textures: CityTextures,
  jacketHex: string,
  pantsHex: string,
  skinHex: string,
  name: string,
  accentHex: string,
  isSoftwareGl: boolean,
  showName: boolean
): HumanoidRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const jacketMat = new THREE.MeshStandardMaterial({ color: jacketHex, roughness: 0.44, metalness: 0.12 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: '#e2e5e8', roughness: 0.88 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.86 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.68 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#241c17', roughness: 0.82 });
  const shadeMat = new THREE.MeshPhysicalMaterial({ color: '#0d131a', roughness: 0.08, metalness: 0.85, clearcoat: 1.0 });

  // Rounded Legs (hip pivots at y = 0.90)
  const makeLeg = (x: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.9, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.28, 6, 10), pantsMat);
    thigh.position.y = -0.22;
    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.28, 6, 10), pantsMat);
    calf.position.y = -0.58;
    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.14, 5, 8).rotateX(Math.PI / 2), shoeMat);
    shoe.position.set(0, -0.82, 0.05);
    leg.add(thigh, calf, shoe);
    leg.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = !isSoftwareGl;
    });
    return leg;
  };
  const leftLeg = makeLeg(0.12);
  const rightLeg = makeLeg(-0.12);
  bodyPivot.add(leftLeg, rightLeg);

  // Sculpted Torso (smooth tapered oval pelvis + chest + leather jacket shoulders)
  const waist = new THREE.Mesh(new THREE.CapsuleGeometry(0.185, 0.16, 6, 12), pantsMat);
  waist.scale.set(1.08, 1, 0.72);
  waist.position.y = 0.96;
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.26, 8, 14), jacketMat);
  chest.scale.set(1.12, 1, 0.72);
  chest.position.y = 1.24;
  chest.castShadow = !isSoftwareGl;
  const innerShirt = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.42, 10), shirtMat);
  innerShirt.position.set(0, 1.22, 0.095);
  bodyPivot.add(waist, chest, innerShirt);

  // Sculpted Shoulders + Rounded Arms
  const makeArm = (x: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(x, 1.38, 0);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), jacketMat);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.22, 5, 8), jacketMat);
    upper.position.y = -0.15;
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.2, 5, 8), skinMat);
    fore.position.set(0, -0.36, 0.06);
    fore.rotation.x = -0.35;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), skinMat);
    hand.position.set(0, -0.46, 0.12);
    arm.add(shoulder, upper, fore, hand);
    arm.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = !isSoftwareGl;
    });
    return arm;
  };
  const leftArm = makeArm(0.27);
  const rightArm = makeArm(-0.27);
  bodyPivot.add(leftArm, rightArm);

  // Smooth Oval Head + Neck + Hair + Aviator Shades
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.5, 0);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.078, 0.12, 10), skinMat);
  neck.position.y = 0.04;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.142, 14, 12), skinMat);
  head.scale.set(0.92, 1.12, 0.98);
  head.position.y = 0.19;
  head.castShadow = !isSoftwareGl;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.146, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.scale.set(0.96, 1.05, 1.0);
  hair.position.set(0, 0.22, -0.02);
  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.048, 0.06), shadeMat);
  shades.position.set(0, 0.2, 0.12);
  headPivot.add(neck, head, hair, shades);
  bodyPivot.add(headPivot);

  // Weapon mount
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.05, -0.26, 0.22);
  rightArm.add(weaponMount);

  const weaponMeshes: Record<WeaponId, THREE.Group> = {
    rifle: buildGun('rifle'),
    smg: buildGun('smg'),
    shotgun: buildGun('shotgun'),
    sniper: buildGun('sniper'),
  };
  (Object.keys(weaponMeshes) as WeaponId[]).forEach((k) => {
    weaponMeshes[k].visible = false;
    weaponMount.add(weaponMeshes[k]);
  });

  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, 0.025, 0.78);
  weaponMount.add(muzzleTip);
  const flashMat = new THREE.SpriteMaterial({
    map: textures.muzzleFlash,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0,
  });
  const muzzleFlashSprite = new THREE.Sprite(flashMat);
  muzzleFlashSprite.scale.set(0.85, 0.85, 1);
  muzzleTip.add(muzzleFlashSprite);

  // Deployable Parachute for FF-style Drop-In
  const parachute = new THREE.Group();
  parachute.position.set(0, 4.0, 0);
  const canopyMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.72, side: THREE.DoubleSide });
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.35, 16, 1, false, 0, Math.PI), canopyMat);
  canopy.rotation.z = Math.PI / 2;
  canopy.rotation.y = Math.PI / 2;
  canopy.scale.set(1, 0.7, 0.52);
  parachute.add(canopy);
  const cordPts = [
    new THREE.Vector3(-0.2, -2.5, 0), new THREE.Vector3(-2.1, -0.2, 0.4),
    new THREE.Vector3(-0.2, -2.5, 0), new THREE.Vector3(-2.1, -0.2, -0.4),
    new THREE.Vector3(0.2, -2.5, 0), new THREE.Vector3(2.1, -0.2, 0.4),
    new THREE.Vector3(0.2, -2.5, 0), new THREE.Vector3(2.1, -0.2, -0.4),
  ];
  parachute.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(cordPts),
      new THREE.LineBasicMaterial({ color: '#e5e7eb', transparent: true, opacity: 0.7 })
    )
  );
  parachute.visible = false;
  root.add(parachute);

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: textures.contactShadow, transparent: true, opacity: 0.62, depthWrite: false })
  );
  shadow.position.y = 0.04;
  root.add(shadow);

  // Floating Name tag
  const nameTex = makeLabelTex(name, accentHex);
  const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthTest: false }));
  nameSprite.position.set(0, 2.24, 0);
  nameSprite.scale.set(1.85, 0.42, 1);
  nameSprite.visible = showName;
  root.add(nameSprite);

  let walkPhase = 0;

  return {
    root,
    bodyPivot,
    headPivot,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    weaponMount,
    parachute,
    muzzleFlashSprite,
    nameSprite,
    setWeapon: (w: WeaponId | null) => {
      (Object.keys(weaponMeshes) as WeaponId[]).forEach((k) => {
        weaponMeshes[k].visible = w === k;
      });
    },
    setParachute: (open: boolean) => {
      parachute.visible = open;
    },
    animate: ({ dt, moveSpeed, crouching, aiming, skydiving, chuteOpen, pitch, time, muzzleFlash, visible }) => {
      root.visible = visible;
      if (!visible) return;

      if (skydiving && !chuteOpen) {
        bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 1.25, 8, dt);
        bodyPivot.position.y = 0.7;
        leftArm.rotation.set(-0.9, 0, 0.6);
        rightArm.rotation.set(-0.9, 0, -0.6);
        leftLeg.rotation.set(-0.35, 0, 0.18);
        rightLeg.rotation.set(-0.35, 0, -0.18);
        shadow.visible = false;
      } else if (chuteOpen) {
        bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, Math.sin(time * 2) * 0.08, 6, dt);
        bodyPivot.position.y = 0;
        leftArm.rotation.set(-2.3, 0, 0.25);
        rightArm.rotation.set(-2.3, 0, -0.25);
        shadow.visible = false;
      } else {
        bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 0, 10, dt);
        bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, crouching ? -0.32 : 0, 12, dt);
        shadow.visible = true;

        if (moveSpeed > 0.35) {
          walkPhase += dt * (4.4 + moveSpeed * 1.1);
          const swing = Math.min(0.75, moveSpeed * 0.095);
          leftLeg.rotation.x = Math.sin(walkPhase) * swing;
          rightLeg.rotation.x = -Math.sin(walkPhase) * swing;
          if (!aiming) {
            leftArm.rotation.set(-Math.sin(walkPhase) * swing * 0.6, 0, 0.1);
            rightArm.rotation.set(Math.sin(walkPhase) * swing * 0.5, 0, -0.1);
          }
        } else {
          leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, crouching ? -0.38 : 0, 10, dt);
          rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, crouching ? 0.28 : 0, 10, dt);
          if (!aiming) {
            leftArm.rotation.set(0.05, 0, 0.12);
            rightArm.rotation.set(0.05, 0, -0.12);
          }
        }

        if (aiming) {
          rightArm.rotation.set(-1.48 + pitch * 0.72, 0.1, 0);
          leftArm.rotation.set(-1.38 + pitch * 0.65, -0.45, 0);
        }
        headPivot.rotation.x = THREE.MathUtils.clamp(pitch * 0.55, -0.4, 0.4);
      }

      flashMat.opacity = muzzleFlash;
      muzzleFlashSprite.material.rotation = Math.random() * Math.PI * 2;
    },
    getMuzzleWorldPos: (out: THREE.Vector3) => {
      muzzleTip.getWorldPosition(out);
      return out;
    },
    dispose: () => {
      nameTex.dispose();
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
