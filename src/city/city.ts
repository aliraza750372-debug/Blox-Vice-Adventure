import * as THREE from 'three';
import type { BoxCollider } from './types';
import type { CityTextures } from './textures';

export const CITY_HALF = 195;

export interface CityDistrict {
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const DISTRICTS: CityDistrict[] = [
  { name: 'Downtown Los Sol', minX: -75, maxX: 75, minZ: -95, maxZ: 35 },
  { name: 'Del Sol Beachfront', minX: -195, maxX: 195, minZ: 70, maxZ: 195 },
  { name: 'Harbor Pier', minX: -195, maxX: -65, minZ: 15, maxZ: 160 },
  { name: 'Westside Commercial', minX: -195, maxX: -75, minZ: -170, maxZ: 15 },
  { name: 'Eastside Heights', minX: 75, maxX: 195, minZ: -170, maxZ: 70 },
  { name: 'Midtown Plaza', minX: -75, maxX: 75, minZ: -195, maxZ: -95 },
];

export interface LosSolCity {
  group: THREE.Group;
  colliders: BoxCollider[];
  skyMesh: THREE.Mesh;
  oceanMesh: THREE.Mesh;
  waypointGroup: THREE.Group;
  waypointBeam: THREE.Mesh;
  waypointRing: THREE.Mesh;
  sunDir: THREE.Vector3;
  getDistrictAt: (x: number, z: number) => string;
  update: (time: number) => void;
  setWaypoint: (x: number, z: number, visible: boolean, colorHex?: string) => void;
  dispose: () => void;
}

const SkySunsetShader = {
  uniforms: {
    uSunDir: { value: new THREE.Vector3(-0.62, 0.24, 0.74).normalize() },
  },
  vertexShader: `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 uSunDir;
    varying vec3 vDir;
    void main() {
      vec3 d = normalize(vDir);
      float h = clamp(d.y, 0.0, 1.0);
      vec3 zenith = vec3(0.16, 0.31, 0.56);
      vec3 mid = vec3(0.56, 0.54, 0.62);
      vec3 horizon = vec3(0.95, 0.68, 0.45);
      vec3 col = mix(horizon, mid, pow(h, 0.36));
      col = mix(col, zenith, smoothstep(0.18, 0.85, h));
      float s = max(dot(d, normalize(uSunDir)), 0.0);
      col += vec3(1.0, 0.76, 0.44) * pow(s, 14.0) * 0.42;
      col += vec3(1.0, 0.94, 0.82) * pow(s, 360.0) * 1.4;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

function buildPalmTree(trunkMat: THREE.Material, frondMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const lean = 0.7 + Math.random() * 1.1;
  const h = 8.5 + Math.random() * 3.8;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(lean * 0.35, h * 0.42, lean * 0.15),
    new THREE.Vector3(lean * 0.9, h * 0.82, lean * 0.4),
    new THREE.Vector3(lean, h, lean * 0.55),
  ]);
  const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.24, 7, false), trunkMat);
  g.add(trunk);

  const top = new THREE.Vector3(lean, h, lean * 0.55);
  const frondCount = 8;
  for (let i = 0; i < frondCount; i++) {
    const a = (i / frondCount) * Math.PI * 2 + Math.random() * 0.2;
    const len = 3.2 + Math.random() * 1.2;
    const fCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(a) * len * 0.45, 0.75, Math.sin(a) * len * 0.45),
      new THREE.Vector3(Math.cos(a) * len, -0.85, Math.sin(a) * len),
    ]);
    const fGeo = new THREE.TubeGeometry(fCurve, 6, 0.22, 4, false);
    fGeo.scale(1, 0.24, 1);
    const frond = new THREE.Mesh(fGeo, frondMat);
    frond.position.copy(top);
    g.add(frond);
  }
  return g;
}

export function createLosSolCity(textures: CityTextures, isSoftwareGl: boolean): LosSolCity {
  const group = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  const sunDir = new THREE.Vector3(-0.62, 0.24, 0.74).normalize();

  // 1. Golden-Hour Coastal Sky Dome
  const skyGeo = track(new THREE.SphereGeometry(950, 32, 20));
  const skyMat = track(
    new THREE.ShaderMaterial({
      vertexShader: SkySunsetShader.vertexShader,
      fragmentShader: SkySunsetShader.fragmentShader,
      uniforms: { uSunDir: { value: sunDir } },
      side: THREE.BackSide,
      depthWrite: false,
    })
  );
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);

  // 2. Vast Asphalt Ground Base & Coastal Beachfront
  const roadMat = track(
    new THREE.MeshPhysicalMaterial({
      map: textures.asphalt,
      bumpMap: textures.asphaltBump,
      bumpScale: 0.06,
      roughness: 0.82,
      metalness: 0.08,
      clearcoat: 0.16,
      clearcoatRoughness: 0.42,
    })
  );
  const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(460, 420)), roadMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, -20);
  ground.receiveShadow = !isSoftwareGl;
  group.add(ground);

  // Sandy beach strip on the south coast (z: 112..172)
  const sandMat = track(new THREE.MeshStandardMaterial({ map: textures.sand, roughness: 0.96 }));
  const beach = new THREE.Mesh(track(new THREE.PlaneGeometry(520, 68)), sandMat);
  beach.rotation.x = -Math.PI / 2;
  beach.position.set(0, 0.03, 144);
  beach.receiveShadow = !isSoftwareGl;
  group.add(beach);

  // Sparkling Pacific Bay Ocean (z > 164)
  const oceanMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#1b5873',
      roughness: 0.14,
      metalness: 0.28,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
    })
  );
  const oceanMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(1800, 900)), oceanMat);
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.set(0, -0.55, 610);
  group.add(oceanMesh);

  // Road lane markings (clean realistic double-yellow & dashed white)
  const lineYellow = track(new THREE.MeshBasicMaterial({ color: '#cfa244', polygonOffset: true, polygonOffsetFactor: -1 }));
  const lineWhite = track(new THREE.MeshBasicMaterial({ color: '#d8dad8', polygonOffset: true, polygonOffsetFactor: -1 }));
  const dashXGeo = track(new THREE.PlaneGeometry(4.5, 0.22).rotateX(-Math.PI / 2));
  const dashZGeo = track(new THREE.PlaneGeometry(0.22, 4.5).rotateX(-Math.PI / 2));

  const roadCoords = [-120, -60, 0, 60, 120];
  for (const rz of [-120, -60, 0, 60, 102]) {
    const solid = new THREE.Mesh(track(new THREE.PlaneGeometry(360, 0.22).rotateX(-Math.PI / 2)), lineYellow);
    solid.position.set(0, 0.04, rz);
    group.add(solid);
    for (let x = -170; x <= 170; x += 14) {
      if (Math.abs(x % 60) < 12) continue;
      const d1 = new THREE.Mesh(dashXGeo, lineWhite);
      d1.position.set(x, 0.04, rz + 4.4);
      const d2 = new THREE.Mesh(dashXGeo, lineWhite);
      d2.position.set(x, 0.04, rz - 4.4);
      group.add(d1, d2);
    }
  }
  for (const rx of roadCoords) {
    const solid = new THREE.Mesh(track(new THREE.PlaneGeometry(0.22, 270).rotateX(-Math.PI / 2)), lineYellow);
    solid.position.set(rx, 0.04, -22);
    group.add(solid);
    for (let z = -150; z <= 95; z += 14) {
      if (Math.abs(z % 60) < 12) continue;
      const d1 = new THREE.Mesh(dashZGeo, lineWhite);
      d1.position.set(rx + 4.4, 0.04, z);
      const d2 = new THREE.Mesh(dashZGeo, lineWhite);
      d2.position.set(rx - 4.4, 0.04, z);
      group.add(d1, d2);
    }
  }

  // Materials for city architecture
  const sidewalkMat = track(new THREE.MeshStandardMaterial({ map: textures.sidewalk, roughness: 0.9 }));
  const glassMatA = track(
    new THREE.MeshPhysicalMaterial({
      map: textures.glassTowerA,
      emissiveMap: textures.glassTowerEmissive,
      emissive: new THREE.Color('#ffdfb5'),
      emissiveIntensity: 0.42,
      roughness: 0.24,
      metalness: 0.58,
      clearcoat: 0.55,
    })
  );
  const glassMatB = track(
    new THREE.MeshPhysicalMaterial({
      map: textures.glassTowerB,
      emissiveMap: textures.glassTowerEmissive,
      emissive: new THREE.Color('#ffd3a0'),
      emissiveIntensity: 0.36,
      roughness: 0.28,
      metalness: 0.48,
      clearcoat: 0.45,
    })
  );
  const stuccoA = track(new THREE.MeshStandardMaterial({ map: textures.stuccoWarm, roughness: 0.85 }));
  const stuccoB = track(new THREE.MeshStandardMaterial({ map: textures.stuccoCream, roughness: 0.84 }));
  const concreteMat = track(new THREE.MeshStandardMaterial({ color: '#8b8c88', roughness: 0.88 }));
  const darkTrimMat = track(new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.46, metalness: 0.6 }));
  const woodMat = track(new THREE.MeshStandardMaterial({ map: textures.wood, roughness: 0.86 }));
  const grassMat = track(new THREE.MeshStandardMaterial({ map: textures.grass, roughness: 0.96 }));

  const addBuilding = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    mat: THREE.Material,
    stepped = true
  ) => {
    // Raised sidewalk slab beneath every block
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(cx, h * 0.5, cz);
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = !isSoftwareGl;
    group.add(mesh);

    // Rooftop parapet trim & stepped penthouse/HVAC so skyline feels architectural, NOT boxes
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.5, 0.8, d + 0.5)), concreteMat);
    cap.position.set(cx, h + 0.4, cz);
    group.add(cap);

    if (stepped && h > 16) {
      const upperH = h * 0.22;
      const upper = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.64, upperH, d * 0.64)), mat);
      upper.position.set(cx, h + upperH * 0.5, cz);
      upper.castShadow = !isSoftwareGl;
      group.add(upper);
      const hvac = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.22, 2.2, d * 0.22)), darkTrimMat);
      hvac.position.set(cx + w * 0.14, h + upperH + 1.1, cz - d * 0.1);
      group.add(hvac);
    }

    colliders.push({
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minY: 0,
      maxY: h + 2,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
    });
  };

  // Create crisp city blocks between the road grid (road centers at -120, -60, 0, 60, 120; road width ~18m)
  const blockCentersX = [-150, -90, -30, 30, 90, 150];
  const blockCentersZ = [-150, -90, -30, 30];

  for (const bx of blockCentersX) {
    for (const bz of blockCentersZ) {
      // Sidewalk island slab
      const sw = new THREE.Mesh(track(new THREE.BoxGeometry(40, 0.22, 40)), sidewalkMat);
      sw.position.set(bx, 0.11, bz);
      sw.receiveShadow = !isSoftwareGl;
      group.add(sw);

      // Leave Downtown Plaza (30, 30) as open grassy park with fountain!
      if (bx === 30 && bz === 30) {
        const lawn = new THREE.Mesh(track(new THREE.BoxGeometry(36, 0.26, 36)), grassMat);
        lawn.position.set(bx, 0.14, bz);
        lawn.receiveShadow = !isSoftwareGl;
        group.add(lawn);
        const basin = new THREE.Mesh(track(new THREE.CylinderGeometry(6.5, 6.8, 0.85, 24)), concreteMat);
        basin.position.set(bx, 0.45, bz);
        group.add(basin);
        const fWater = new THREE.Mesh(track(new THREE.CylinderGeometry(5.6, 5.6, 0.65, 24)), oceanMat);
        fWater.position.set(bx, 0.52, bz);
        group.add(fWater);
        continue;
      }

      // Leave (-30, 30) open as central garage/safehouse spawn plaza with canopy!
      if (bx === -30 && bz === 30) {
        const roof = new THREE.Mesh(track(new THREE.BoxGeometry(18, 0.6, 12)), darkTrimMat);
        roof.position.set(bx, 4.8, bz - 6);
        roof.castShadow = !isSoftwareGl;
        group.add(roof);
        [[-8, -11], [8, -11], [-8, -1], [8, -1]].forEach(([ox, oz]) => {
          const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.3, 4.8, 10)), concreteMat);
          p.position.set(bx + ox, 2.4, bz + oz);
          group.add(p);
        });
        continue;
      }

      const isDowntown = Math.abs(bx) <= 45 && bz >= -100 && bz <= 40;
      if (isDowntown) {
        const h = 36 + ((Math.abs(bx * 7 + bz * 13) % 5) * 11);
        addBuilding(bx, bz, 28, 28, h, (bx + bz) % 20 === 0 ? glassMatA : glassMatB, true);
      } else {
        const h1 = 12 + (Math.abs(bx * 3 + bz * 5) % 4) * 5;
        const h2 = 9 + (Math.abs(bx * 11 + bz * 2) % 3) * 4;
        addBuilding(bx - 8.5, bz - 4, 15, 24, h1, stuccoA, false);
        addBuilding(bx + 9.0, bz + 4, 14, 22, h2, bz < -60 ? glassMatB : stuccoB, h2 > 14);
      }
    }
  }

  // Harbor Pier wooden boardwalk extending out over the bay (-110, 122..210)
  const pier = new THREE.Mesh(track(new THREE.BoxGeometry(22, 1.2, 92)), woodMat);
  pier.position.set(-110, 0.25, 168);
  pier.receiveShadow = !isSoftwareGl;
  group.add(pier);
  // Pier rail bollards
  for (let z = 130; z <= 210; z += 16) {
    [-100, -120].forEach((x) => {
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.28, 1.6, 8)), woodMat);
      post.position.set(x, 1.3, z);
      group.add(post);
    });
  }

  // Realistic Curved California Palm Trees lining Beachfront & Downtown Avenues
  const palmTrunkMat = track(new THREE.MeshStandardMaterial({ color: '#7a5d42', roughness: 0.94 }));
  const palmFrondMat = track(new THREE.MeshStandardMaterial({ color: '#3f6a34', roughness: 0.78 }));
  const palmCoords: Array<[number, number]> = [
    [-150, 114], [-126, 114], [-86, 114], [-46, 114], [-12, 114], [18, 114], [52, 114], [88, 114], [126, 114], [156, 114],
    [16, 16], [44, 16], [16, 44], [44, 44],
    [-12, 16], [-48, 16], [-12, -46], [12, -46],
    [72, 14], [72, -14], [-72, 14], [-72, -14],
  ];
  palmCoords.forEach(([px, pz]) => {
    const palm = buildPalmTree(palmTrunkMat, palmFrondMat);
    palm.position.set(px, 0.08, pz);
    group.add(palm);
  });

  // Subtle Realistic Street Lamps along Main Avenue
  const poleMat = track(new THREE.MeshStandardMaterial({ color: '#2e343c', roughness: 0.45, metalness: 0.7 }));
  const bulbMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffebd0',
      emissive: '#ffb86c',
      emissiveIntensity: 0.95,
    })
  );
  for (let x = -132; x <= 132; x += 36) {
    [-10.5, 10.5].forEach((z) => {
      const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.1, 0.14, 7.2, 8)), poleMat);
      pole.position.set(x, 3.6, z);
      const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.14, 1.8)), poleMat);
      arm.position.set(x, 7.1, z > 0 ? z - 0.8 : z + 0.8);
      const bulb = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.12, 0.56)), bulbMat);
      bulb.position.set(x, 7.0, z > 0 ? z - 1.5 : z + 1.5);
      group.add(pole, arm, bulb);
    });
  }

  // Mission Waypoint Beacon (golden glowing cylinder + ground ring)
  const waypointGroup = new THREE.Group();
  const wpMat = track(
    new THREE.MeshBasicMaterial({
      color: '#f5b041',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const waypointBeam = new THREE.Mesh(track(new THREE.CylinderGeometry(1.1, 1.8, 42, 20, 1, true)), wpMat);
  waypointBeam.position.y = 21;
  const waypointRing = new THREE.Mesh(
    track(new THREE.RingGeometry(2.6, 3.4, 32).rotateX(-Math.PI / 2)),
    track(new THREE.MeshBasicMaterial({ color: '#f5b041', transparent: true, opacity: 0.82, side: THREE.DoubleSide }))
  );
  waypointRing.position.y = 0.22;
  waypointGroup.add(waypointBeam, waypointRing);
  waypointGroup.visible = false;
  group.add(waypointGroup);

  return {
    group,
    colliders,
    skyMesh,
    oceanMesh,
    waypointGroup,
    waypointBeam,
    waypointRing,
    sunDir,
    getDistrictAt: (x: number, z: number) => {
      const found = DISTRICTS.find((d) => x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ);
      return found?.name ?? 'Los Sol Bay';
    },
    update: (time: number) => {
      oceanMesh.position.y = -0.55 + Math.sin(time * 0.7) * 0.12;
      if (waypointGroup.visible) {
        const s = 1 + Math.sin(time * 4.2) * 0.1;
        waypointRing.scale.set(s, 1, s);
      }
    },
    setWaypoint: (x: number, z: number, visible: boolean, colorHex = '#f5b041') => {
      waypointGroup.visible = visible;
      if (visible) {
        waypointGroup.position.set(x, 0, z);
        (waypointBeam.material as THREE.MeshBasicMaterial).color.set(colorHex);
        (waypointRing.material as THREE.MeshBasicMaterial).color.set(colorHex);
      }
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
