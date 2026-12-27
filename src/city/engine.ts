import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  type BoxCollider,
  type CityHudSnapshot,
  type GamePhase,
  type KillFeedItem,
  type MinimapEntity,
  type MissionObjective,
  type VehicleKind,
  type WeaponId,
  WEAPONS,
  WEAPON_ORDER,
} from './types';
import { createCityTextures, type CityTextures } from './textures';
import { CITY_HALF, createLosSolCity, type LosSolCity } from './city';
import { createVehicleRig, type VehicleRig } from './vehicles';
import { createHumanoidRig, type HumanoidRig } from './character';
import { CityAudio } from './audio';
import type { CityNet } from './net';
import type { NetPlayerState, NetVehicleState, S2CMsg } from './protocol';

interface RemotePlayer {
  id: string;
  name: string;
  color: string;
  rig: HumanoidRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  tx: number;
  ty: number;
  tz: number;
  tyaw: number;
  tpitch: number;
  moveSpeed: number;
  crouching: boolean;
  aiming: boolean;
  skydiving: boolean;
  chuteOpen: boolean;
  inVehicleId: string | null;
  weapon: WeaponId;
  alive: boolean;
  muzzleFlash: number;
}

interface DrivableCar {
  id: string;
  kind: VehicleKind;
  rig: VehicleRig;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  tx: number;
  tz: number;
  tyaw: number;
  driverId: string | null;
  isPolice: boolean;
  steerVisual: number;
  wheelSpin: number;
  shootCooldown: number;
}

interface NpcEnemy {
  id: string;
  rig: HumanoidRig;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  alive: boolean;
  isPolice: boolean;
  shootTimer: number;
  muzzleFlash: number;
  patrolX: number;
  patrolZ: number;
}

interface SupplyCrate {
  id: number;
  x: number;
  z: number;
  mesh: THREE.Group;
  collected: boolean;
}

interface TracerFX {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  life: number;
}

interface PuffFX {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const MISSION_TEMPLATES = [
  {
    title: 'Harbor Boost Delivery',
    description: 'Get in a car [F] and drive to Harbor Pier.',
    reward: 2500,
    kind: 'deliver' as const,
    targetX: -110,
    targetZ: 145,
    goal: 1,
    timerSec: 75,
  },
  {
    title: 'Syndicate Takedown',
    description: 'Eliminate the 3 armed guards at Downtown Plaza.',
    reward: 4000,
    kind: 'eliminate' as const,
    targetX: 30,
    targetZ: 30,
    goal: 3,
    timerSec: null,
  },
  {
    title: 'City Supply Run',
    description: 'Collect 3 golden supply crates across Los Sol.',
    reward: 3500,
    kind: 'collect' as const,
    targetX: 60,
    targetZ: -60,
    goal: 3,
    timerSec: null,
  },
  {
    title: 'Outrun the Heat',
    description: 'Shake the interceptors and reach Safehouse.',
    reward: 6000,
    kind: 'escape' as const,
    targetX: -30,
    targetZ: 30,
    goal: 1,
    timerSec: 65,
  },
];

function rayBox(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  b: BoxCollider, maxDist: number
): number | null {
  let tmin = 0;
  let tmax = maxDist;
  const axes: Array<[number, number, number, number]> = [
    [ox, dx, b.minX, b.maxX],
    [oy, dy, b.minY, b.maxY],
    [oz, dz, b.minZ, b.maxZ],
  ];
  for (const [o, d, mn, mx] of axes) {
    if (Math.abs(d) < 1e-6) {
      if (o < mn || o > mx) return null;
    } else {
      const inv = 1 / d;
      let t1 = (mn - o) * inv;
      let t2 = (mx - o) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin > 0 ? tmin : null;
}

function raySphere(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  cx: number, cy: number, cz: number,
  r: number, maxDist: number
): number | null {
  const lx = ox - cx;
  const ly = oy - cy;
  const lz = oz - cz;
  const b = lx * dx + ly * dy + lz * dz;
  const c = lx * lx + ly * ly + lz * lz - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 && t <= maxDist ? t : null;
}

export class LosSolEngine {
  private container: HTMLElement;
  private net: CityNet;
  private onHud: (s: CityHudSnapshot) => void;
  private audio = new CityAudio();
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: CityTextures;
  private city: LosSolCity;
  private sunLight: THREE.DirectionalLight;
  private isSoftwareGl: boolean;

  private localRig: HumanoidRig;
  private remotePlayers = new Map<string, RemotePlayer>();
  private vehicles = new Map<string, DrivableCar>();
  private enemies: NpcEnemy[] = [];
  private crates: SupplyCrate[] = [];
  private tracers: TracerFX[] = [];
  private puffs: PuffFX[] = [];
  private dynamicGroup = new THREE.Group();
  private fxGroup = new THREE.Group();

  // Local state
  private phase: GamePhase = 'title';
  private localId = 'local';
  private roomCode: string | null = null;
  private pvpEnabled = true;
  private px = -30;
  private py = 0.22;
  private pz = 28;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private pyaw = Math.PI * 0.75;
  private ppitch = 0;
  private pSpeed = 0;
  private airborne = false;
  private chuteOpen = false;
  private hp = 100;
  private armor = 65;
  private cash = 1200;
  private xp = 0;
  private wantedStars = 0;
  private wantedDecayTimer = 0;
  private kills = 0;
  private missionsCompleted = 0;
  private drivingCarId: string | null = null;
  private nitro = 100;
  private wastedTimer = 0;
  private localMuzzle = 0;

  // Weapons
  private activeWeapon: WeaponId = 'rifle';
  private mags: Record<WeaponId, number> = { rifle: 30, smg: 32, shotgun: 8, sniper: 5 };
  private reserves: Record<WeaponId, number> = { rifle: 180, smg: 224, shotgun: 48, sniper: 35 };
  private fireCd = 0;
  private reloading = false;
  private reloadTimer = 0;
  private recoil = 0;

  // Missions
  private missionIdx = 0;
  private mission: MissionObjective | null = null;
  private missionBanner: string | null = null;
  private missionBannerTimer = 0;

  // UI/Feedback
  private hitMarker: CityHudSnapshot['hitMarker'] = 'none';
  private hitMarkerTimer = 0;
  private damageFlash = 0;
  private promptText: string | null = null;
  private killFeed: KillFeedItem[] = [];
  private feedSeq = 1;
  private pointerLocked = false;
  private mouseDown = false;
  private rightMouseDown = false;
  private dragLook = false;
  private lastX = 0;
  private lastY = 0;
  private keys = new Set<string>();
  private mobile = { moveX: 0, moveY: 0, firing: false, ads: false };

  // Loop & helpers
  private camPos = new THREE.Vector3(-42, 16, 48);
  private camLook = new THREE.Vector3(-12, 4, 0);
  private camFov = 62;
  private frameId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private syncAccum = 0;
  private hudAccum = 0;
  private destroyed = false;
  private unsubNet: (() => void) | null = null;
  private _v1 = new THREE.Vector3();
  private _v2 = new THREE.Vector3();
  private _dir = new THREE.Vector3();

  // Bound events
  private onResizeB: () => void;
  private onKeyDownB: (e: KeyboardEvent) => void;
  private onKeyUpB: (e: KeyboardEvent) => void;
  private onMouseDownB: (e: MouseEvent) => void;
  private onMouseUpB: (e: MouseEvent) => void;
  private onMouseMoveB: (e: MouseEvent) => void;
  private onWheelB: (e: WheelEvent) => void;
  private onContextMenuB: (e: MouseEvent) => void;
  private onPointerLockB: () => void;
  private onBlurB: () => void;

  constructor(container: HTMLElement, net: CityNet, onHud: (s: CityHudSnapshot) => void) {
    this.container = container;
    this.net = net;
    this.onHud = onHud;

    this.isSoftwareGl = (() => {
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const w = Math.max(320, container.clientWidth || window.innerWidth);
    const h = Math.max(240, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({ antialias: !this.isSoftwareGl, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#c8a888');
    this.scene.fog = new THREE.FogExp2('#c2a58c', 0.0028);

    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.2, 1200);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Warm golden sunset lighting rig
    this.scene.add(new THREE.HemisphereLight('#f2c09b', '#2b3848', 0.58));
    this.sunLight = new THREE.DirectionalLight('#ffd39b', 2.05);
    this.sunLight.position.set(-120, 72, 130);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      const d = 90;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 20;
      this.sunLight.shadow.camera.far = 340;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.028;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const coolRim = new THREE.DirectionalLight('#7ea6cc', 0.42);
    coolRim.position.set(100, 48, -90);
    this.scene.add(coolRim);

    this.textures = createCityTextures(this.renderer);
    this.city = createLosSolCity(this.textures, this.isSoftwareGl);
    this.scene.add(this.city.group);
    this.scene.add(this.dynamicGroup);
    this.scene.add(this.fxGroup);

    // Local Player (smooth anatomical rig wearing dark leather jacket & jeans)
    this.localRig = createHumanoidRig(this.textures, '#2b3138', '#233246', '#d6a47d', 'You', '#f5b041', this.isSoftwareGl, false);
    this.localRig.setWeapon(this.activeWeapon);
    this.dynamicGroup.add(this.localRig.root);

    // Seed default showcase cars so the city looks alive even on title screen!
    this.ensureDefaultCars();
    if (!this.isSoftwareGl) this.renderer.compile(this.scene, this.camera);

    this.unsubNet = this.net.onMessage((msg) => this.handleServerMsg(msg));

    this.onResizeB = () => {
      const nw = Math.max(320, this.container.clientWidth || window.innerWidth);
      const nh = Math.max(240, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = nw / nh;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(nw, nh);
    };
    this.onKeyDownB = this.handleKeyDown.bind(this);
    this.onKeyUpB = (e: KeyboardEvent) => this.keys.delete(e.code);
    this.onMouseDownB = this.handleMouseDown.bind(this);
    this.onMouseUpB = () => {
      this.mouseDown = false;
      this.rightMouseDown = false;
      this.dragLook = false;
    };
    this.onMouseMoveB = this.handleMouseMove.bind(this);
    this.onWheelB = (e: WheelEvent) => {
      if (this.drivingCarId) return;
      const idx = WEAPON_ORDER.indexOf(this.activeWeapon);
      const next = (idx + (e.deltaY > 0 ? 1 : -1) + WEAPON_ORDER.length) % WEAPON_ORDER.length;
      this.switchWeapon(WEAPON_ORDER[next]);
    };
    this.onContextMenuB = (e: MouseEvent) => {
      if (this.phase === 'playing') e.preventDefault();
    };
    this.onPointerLockB = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    };
    this.onBlurB = () => {
      this.keys.clear();
      this.mouseDown = false;
      this.rightMouseDown = false;
      this.dragLook = false;
    };

    window.addEventListener('resize', this.onResizeB);
    window.addEventListener('keydown', this.onKeyDownB, { passive: false });
    window.addEventListener('keyup', this.onKeyUpB);
    window.addEventListener('mousemove', this.onMouseMoveB);
    window.addEventListener('mouseup', this.onMouseUpB);
    window.addEventListener('blur', this.onBlurB);
    document.addEventListener('pointerlockchange', this.onPointerLockB);
    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.onMouseDownB);
    dom.addEventListener('wheel', this.onWheelB, { passive: true });
    dom.addEventListener('contextmenu', this.onContextMenuB);

    this.emitHud();
    this.lastTime = performance.now();
    this.tick();
  }

  private ensureDefaultCars(): void {
    const presets: Array<[string, VehicleKind, string, number, number, number]> = [
      ['car_1', 'coupe', '#c82333', -30, 18, Math.PI / 2],
      ['car_2', 'coupe', '#e08e2f', -18, 4, Math.PI / 2],
      ['car_3', 'suv', '#1f2937', 18, 4, -Math.PI / 2],
      ['car_4', 'sedan', '#335c81', 0, -34, 0],
      ['car_5', 'coupe', '#1d4ed8', -60, 40, 0],
      ['car_6', 'suv', '#e2e8f0', 60, 32, Math.PI],
      ['car_7', 'sedan', '#475569', -95, 102, Math.PI / 2],
      ['car_8', 'coupe', '#15803d', 60, -60, 0],
    ];
    for (const [id, kind, paint, x, z, yaw] of presets) {
      if (this.vehicles.has(id)) continue;
      this.spawnCar(id, kind, paint, x, z, yaw, false);
    }
  }

  private spawnCar(
    id: string,
    kind: VehicleKind,
    paint: string,
    x: number,
    z: number,
    yaw: number,
    isPolice: boolean
  ): DrivableCar {
    const rig = createVehicleRig(kind, paint, this.textures, this.isSoftwareGl);
    rig.root.position.set(x, 0.04, z);
    rig.root.rotation.y = yaw;
    this.dynamicGroup.add(rig.root);
    const car: DrivableCar = {
      id,
      kind,
      rig,
      x,
      z,
      yaw,
      speed: 0,
      tx: x,
      tz: z,
      tyaw: yaw,
      driverId: null,
      isPolice,
      steerVisual: 0,
      wheelSpin: 0,
      shootCooldown: 1.5,
    };
    this.vehicles.set(id, car);
    return car;
  }

  public enterCity(dropIn: boolean): void {
    this.audio.unlock();
    this.hp = 100;
    this.armor = 65;
    this.drivingCarId = null;
    if (dropIn) {
      this.px = -30 + (Math.random() - 0.5) * 14;
      this.pz = 28 + (Math.random() - 0.5) * 14;
      this.py = 96;
      this.chuteOpen = false;
      this.phase = 'skydiving';
      this.localRig.setParachute(false);
    } else {
      this.px = -30;
      this.pz = 28;
      this.py = 0.22;
      this.chuteOpen = false;
      this.phase = 'playing';
      this.localRig.setParachute(false);
    }
    if (!this.mission) this.startNextMission();
    this.requestPointerLock();
    this.emitHud();
  }

  public dropFromSky(): void {
    if (this.phase === 'title' || this.phase === 'wasted') return;
    if (this.drivingCarId) this.exitVehicle();
    this.py = 94;
    this.chuteOpen = false;
    this.phase = 'skydiving';
    this.localRig.setParachute(false);
    this.pushFeed('Skydiving over Los Sol — press Space for chute', 'neutral');
  }

  public startNextMission(): void {
    this.clearMissionEntities();
    const tpl = MISSION_TEMPLATES[this.missionIdx % MISSION_TEMPLATES.length];
    this.mission = {
      id: this.missionIdx + 1,
      title: tpl.title,
      description: tpl.description,
      reward: tpl.reward,
      kind: tpl.kind,
      targetX: tpl.targetX,
      targetZ: tpl.targetZ,
      progress: 0,
      goal: tpl.goal,
      timerSec: tpl.timerSec,
    };
    this.missionBanner = `Mission: ${tpl.title}`;
    this.missionBannerTimer = 2.6;
    this.city.setWaypoint(tpl.targetX, tpl.targetZ, true, '#f5b041');

    if (tpl.kind === 'eliminate') {
      const spots: Array<[number, number]> = [
        [24, 24],
        [36, 26],
        [30, 38],
      ];
      spots.forEach(([x, z], i) => this.spawnEnemy(`synd_${i}`, x, z, false));
    } else if (tpl.kind === 'collect') {
      const spots: Array<[number, number]> = [
        [60, -60],
        [0, 60],
        [95, 102],
      ];
      spots.forEach(([x, z], i) => this.spawnCrate(i, x, z));
    } else if (tpl.kind === 'escape') {
      this.wantedStars = 2;
      this.wantedDecayTimer = 30;
      this.spawnPoliceCar('patrol_1', 20, 60);
      this.spawnPoliceCar('patrol_2', -75, 0);
    }
  }

  private clearMissionEntities(): void {
    for (const e of this.enemies) {
      this.dynamicGroup.remove(e.rig.root);
      e.rig.dispose();
    }
    this.enemies = [];
    for (const c of this.crates) {
      this.dynamicGroup.remove(c.mesh);
    }
    this.crates = [];
    for (const [id, v] of this.vehicles.entries()) {
      if (v.isPolice) {
        this.dynamicGroup.remove(v.rig.root);
        v.rig.dispose();
        this.vehicles.delete(id);
      }
    }
  }

  private spawnEnemy(id: string, x: number, z: number, isPolice: boolean): void {
    const rig = createHumanoidRig(
      this.textures,
      isPolice ? '#1e3a5f' : '#6b2020',
      '#1e242b',
      '#cfa07a',
      isPolice ? 'Officer' : 'Syndicate',
      isPolice ? '#38bdf8' : '#ef4444',
      this.isSoftwareGl,
      true
    );
    rig.setWeapon('rifle');
    this.dynamicGroup.add(rig.root);
    this.enemies.push({
      id,
      rig,
      x,
      z,
      yaw: 0,
      hp: isPolice ? 75 : 85,
      alive: true,
      isPolice,
      shootTimer: 1.0 + Math.random(),
      muzzleFlash: 0,
      patrolX: x,
      patrolZ: z,
    });
  }

  private spawnPoliceCar(id: string, x: number, z: number): void {
    if (this.vehicles.has(id)) return;
    this.spawnCar(id, 'patrol', '#1e293b', x, z, 0, true);
  }

  private spawnCrate(id: number, x: number, z: number): void {
    const g = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.85, 0.95),
      new THREE.MeshStandardMaterial({ color: '#d49a3a', roughness: 0.48, metalness: 0.25 })
    );
    box.position.y = 0.5;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.45, 16, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: '#f5b041', transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
    );
    beam.position.y = 8;
    g.add(box, beam);
    g.position.set(x, 0, z);
    this.dynamicGroup.add(g);
    this.crates.push({ id, x, z, mesh: g, collected: false });
  }

  private completeMission(): void {
    if (!this.mission) return;
    const m = this.mission;
    this.cash += m.reward;
    this.xp += 350;
    this.missionsCompleted += 1;
    this.wantedStars = 0;
    this.audio.playMissionChime();
    this.missionBanner = `Mission Passed +$${m.reward.toLocaleString()}`;
    this.missionBannerTimer = 3.0;
    this.pushFeed(`Passed "${m.title}" (+$${m.reward.toLocaleString()})`, 'mission');
    this.net.send({ type: 'mission:completed', title: m.title, reward: m.reward });
    this.missionIdx += 1;
    this.city.setWaypoint(0, 0, false);
    this.mission = null;
    window.setTimeout(() => {
      if (!this.destroyed && this.phase !== 'title') this.startNextMission();
    }, 3400);
  }

  private pushFeed(text: string, tone: KillFeedItem['tone']): void {
    this.killFeed.unshift({ id: this.feedSeq++, text, tone, age: 0 });
    if (this.killFeed.length > 4) this.killFeed.pop();
  }

  private handleServerMsg(msg: S2CMsg): void {
    if (msg.type === 'connected') {
      this.localId = msg.clientId;
      return;
    }
    if (msg.type === 'city:joined') {
      this.roomCode = msg.code;
      this.pvpEnabled = msg.pvpEnabled;
      this.syncRemoteState(msg.players, msg.vehicles);
      this.pushFeed(`Joined online city ${msg.code}`, 'neutral');
      return;
    }
    if (msg.type === 'city:left') {
      this.roomCode = null;
      this.clearRemotePlayers();
      return;
    }
    if (msg.type === 'city:sync') {
      this.pvpEnabled = msg.pvpEnabled;
      this.syncRemoteState(msg.players, msg.vehicles);
      return;
    }
    if (msg.type === 'player:joined') {
      this.pushFeed(`${msg.player.name} joined your city`, 'mission');
      return;
    }
    if (msg.type === 'player:left') {
      const rp = this.remotePlayers.get(msg.id);
      if (rp) {
        this.dynamicGroup.remove(rp.rig.root);
        rp.rig.dispose();
        this.remotePlayers.delete(msg.id);
      }
      this.pushFeed(`${msg.name} left`, 'neutral');
      return;
    }
    if (msg.type === 'player:shoot') {
      const rp = this.remotePlayers.get(msg.id);
      if (rp) rp.muzzleFlash = 1.0;
      const dist = Math.hypot(msg.ox - this.px, msg.oz - this.pz);
      this.audio.playShot(msg.weapon, THREE.MathUtils.clamp(1 - dist / 140, 0.08, 0.8));
      this.spawnTracer(msg.ox, msg.oy, msg.oz, msg.ox + msg.dx * 85, msg.oy + msg.dy * 85, msg.oz + msg.dz * 85, '#ffd485');
      return;
    }
    if (msg.type === 'player:damaged') {
      if (msg.targetId === this.localId) {
        this.hp = msg.hp;
        this.armor = msg.armor;
        this.damageFlash = 0.6;
      } else if (msg.attackerId === this.localId) {
        this.hitMarker = msg.headshot ? 'head' : 'body';
        this.hitMarkerTimer = 0.22;
        this.audio.playHit(msg.headshot);
      }
      return;
    }
    if (msg.type === 'player:killed') {
      this.pushFeed(`${msg.killerName} KO'd ${msg.victimName}`, 'kill');
      if (msg.victimId === this.localId) this.triggerWasted();
      return;
    }
    if (msg.type === 'mission:notice') {
      this.pushFeed(`${msg.byName} passed ${msg.title} (+$${msg.reward.toLocaleString()})`, 'mission');
    }
  }

  private clearRemotePlayers(): void {
    for (const rp of this.remotePlayers.values()) {
      this.dynamicGroup.remove(rp.rig.root);
      rp.rig.dispose();
    }
    this.remotePlayers.clear();
  }

  private syncRemoteState(players: NetPlayerState[], vehicles: NetVehicleState[]): void {
    const aliveIds = new Set<string>();
    for (const sp of players) {
      if (sp.id === this.localId) continue;
      aliveIds.add(sp.id);
      let rp = this.remotePlayers.get(sp.id);
      if (!rp) {
        const rig = createHumanoidRig(this.textures, sp.color, '#1e293b', '#d4a37d', sp.name, sp.color, this.isSoftwareGl, true);
        rig.setWeapon(sp.weapon);
        this.dynamicGroup.add(rig.root);
        rp = {
          id: sp.id, name: sp.name, color: sp.color, rig,
          x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, pitch: sp.pitch,
          tx: sp.x, ty: sp.y, tz: sp.z, tyaw: sp.yaw, tpitch: sp.pitch,
          moveSpeed: sp.moveSpeed, crouching: sp.crouching, aiming: sp.aiming,
          skydiving: sp.skydiving, chuteOpen: sp.chuteOpen,
          inVehicleId: sp.inVehicleId, weapon: sp.weapon, alive: sp.alive, muzzleFlash: 0,
        };
        this.remotePlayers.set(sp.id, rp);
      }
      rp.tx = sp.x;
      rp.ty = sp.y;
      rp.tz = sp.z;
      rp.tyaw = sp.yaw;
      rp.tpitch = sp.pitch;
      rp.moveSpeed = sp.moveSpeed;
      rp.crouching = sp.crouching;
      rp.aiming = sp.aiming;
      rp.skydiving = sp.skydiving;
      rp.chuteOpen = sp.chuteOpen;
      rp.inVehicleId = sp.inVehicleId;
      rp.alive = sp.alive;
      if (rp.weapon !== sp.weapon) {
        rp.weapon = sp.weapon;
        rp.rig.setWeapon(sp.weapon);
      }
      rp.rig.setParachute(sp.chuteOpen);
    }
    for (const [id, rp] of this.remotePlayers.entries()) {
      if (!aliveIds.has(id)) {
        this.dynamicGroup.remove(rp.rig.root);
        rp.rig.dispose();
        this.remotePlayers.delete(id);
      }
    }

    for (const sv of vehicles) {
      let v = this.vehicles.get(sv.id);
      if (!v) {
        v = this.spawnCar(sv.id, sv.kind, sv.paint, sv.x, sv.z, sv.yaw, sv.kind === 'patrol');
      }
      v.driverId = sv.driverId;
      if (sv.driverId !== this.localId) {
        v.tx = sv.x;
        v.tz = sv.z;
        v.tyaw = sv.yaw;
        v.speed = sv.speed;
      }
    }
  }

  private switchWeapon(w: WeaponId): void {
    if (this.activeWeapon === w) return;
    this.activeWeapon = w;
    this.reloading = false;
    this.localRig.setWeapon(w);
  }

  private startReload(): void {
    if (this.reloading || this.drivingCarId) return;
    const spec = WEAPONS[this.activeWeapon];
    if (this.mags[this.activeWeapon] >= spec.magSize || this.reserves[this.activeWeapon] <= 0) return;
    this.reloading = true;
    this.reloadTimer = spec.reloadTime;
    this.audio.playReload();
  }

  private enterNearestVehicle(): void {
    let best: DrivableCar | null = null;
    let bestD = 4.6;
    for (const v of this.vehicles.values()) {
      if (v.driverId && v.driverId !== this.localId) continue;
      const d = Math.hypot(v.x - this.px, v.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    if (!best) return;
    this.drivingCarId = best.id;
    best.driverId = this.localId;
    this.audio.playCarDoor();
    this.net.send({ type: 'vehicle:enter', id: best.id });
    if (best.isPolice && this.wantedStars < 2) {
      this.wantedStars = 2;
      this.wantedDecayTimer = 28;
      this.pushFeed('Stole patrol interceptor · Wanted!', 'wanted');
    }
  }

  private exitVehicle(): void {
    if (!this.drivingCarId) return;
    const car = this.vehicles.get(this.drivingCarId);
    if (car) {
      car.driverId = null;
      this.px = car.x - Math.cos(car.yaw) * (car.rig.halfW + 1.1);
      this.pz = car.z + Math.sin(car.yaw) * (car.rig.halfW + 1.1);
      this.py = 0.22;
      this.pyaw = car.yaw;
      this.net.send({ type: 'vehicle:exit', id: car.id });
    }
    this.drivingCarId = null;
    this.audio.playCarDoor();
    this.audio.updateEngine(false, 0, false);
  }

  private triggerWasted(): void {
    this.phase = 'wasted';
    this.wastedTimer = 3.2;
    if (this.drivingCarId) this.exitVehicle();
    document.exitPointerLock?.();
    this.audio.updateEngine(false, 0, false);
  }

  private respawnLocal(): void {
    this.hp = 100;
    this.armor = 65;
    this.px = -30;
    this.pz = 28;
    this.py = 0.22;
    this.wantedStars = 0;
    this.phase = 'playing';
    this.net.send({ type: 'player:respawn' });
    this.requestPointerLock();
  }

  public requestPointerLock(): void {
    if (this.phase === 'playing' || this.phase === 'skydiving') {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // drag look fallback works seamlessly
      }
    }
  }

  public toggleMute(): boolean {
    const m = this.audio.toggleMute();
    this.emitHud();
    return m;
  }

  public triggerAction(action: 'interact' | 'reload' | 'jump' | 'horn' | 'drop' | 'mission'): void {
    this.audio.unlock();
    if (action === 'interact') {
      if (this.drivingCarId) this.exitVehicle();
      else this.enterNearestVehicle();
    } else if (action === 'reload') {
      this.startReload();
    } else if (action === 'horn' && this.drivingCarId) {
      this.audio.playHorn();
    } else if (action === 'drop') {
      this.dropFromSky();
    } else if (action === 'mission') {
      this.startNextMission();
    } else if (action === 'jump') {
      if (this.phase === 'skydiving' && !this.chuteOpen) this.chuteOpen = true;
      else if (this.phase === 'playing' && !this.drivingCarId && !this.airborne) {
        this.pvy = 7.4;
        this.airborne = true;
      }
    }
  }

  public selectWeapon(w: WeaponId): void {
    this.switchWeapon(w);
  }

  public setMobileInput(p: Partial<typeof this.mobile>): void {
    this.audio.unlock();
    Object.assign(this.mobile, p);
  }

  public lookDelta(dx: number, dy: number): void {
    this.pyaw -= dx * 0.004;
    this.ppitch = THREE.MathUtils.clamp(this.ppitch + dy * 0.0036, -0.75, 0.7);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (document.activeElement?.tagName === 'INPUT') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      if (this.phase !== 'title') e.preventDefault();
    }
    this.keys.add(e.code);
    this.audio.unlock();
    if (e.repeat) return;

    if (e.code === 'KeyF' || e.code === 'KeyE') {
      if (this.phase === 'playing') {
        if (this.drivingCarId) this.exitVehicle();
        else this.enterNearestVehicle();
      }
    } else if (e.code === 'KeyR') {
      this.startReload();
    } else if (e.code === 'KeyG' && this.drivingCarId) {
      this.audio.playHorn();
    } else if (e.code === 'KeyP' && this.phase === 'playing') {
      this.dropFromSky();
    } else if (e.code === 'Space') {
      if (this.phase === 'skydiving') this.chuteOpen = true;
      else if (this.phase === 'playing' && !this.drivingCarId && !this.airborne) {
        this.pvy = 7.4;
        this.airborne = true;
      }
    } else if (e.code === 'Digit1') this.switchWeapon('rifle');
    else if (e.code === 'Digit2') this.switchWeapon('smg');
    else if (e.code === 'Digit3') this.switchWeapon('shotgun');
    else if (e.code === 'Digit4') this.switchWeapon('sniper');
    else if (e.code === 'KeyM') this.toggleMute();
  }

  private handleMouseDown(e: MouseEvent): void {
    this.audio.unlock();
    if (this.phase === 'playing' || this.phase === 'skydiving') {
      if (!this.pointerLocked) {
        this.requestPointerLock();
        this.dragLook = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    }
    if (e.button === 0) this.mouseDown = true;
    if (e.button === 2) this.rightMouseDown = true;
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.phase !== 'playing' && this.phase !== 'skydiving') return;
    const sens = this.rightMouseDown || this.mobile.ads ? 0.0014 : 0.0022;
    if (this.pointerLocked) {
      this.pyaw -= e.movementX * sens;
      this.ppitch = THREE.MathUtils.clamp(this.ppitch + e.movementY * sens, -0.75, 0.7);
    } else if (this.dragLook) {
      this.pyaw -= (e.clientX - this.lastX) * sens * 1.5;
      this.ppitch = THREE.MathUtils.clamp(this.ppitch + (e.clientY - this.lastY) * sens * 1.5, -0.75, 0.7);
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    }
  }

  private resolveCollisions(x: number, z: number, radius: number): [number, number] {
    let rx = x;
    let rz = z;
    for (const c of this.city.colliders) {
      const cx = Math.max(c.minX, Math.min(rx, c.maxX));
      const cz = Math.max(c.minZ, Math.min(rz, c.maxZ));
      const dx = rx - cx;
      const dz = rz - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < radius * radius) {
        const d = Math.sqrt(dSq);
        if (d > 1e-4) {
          rx += (dx / d) * (radius - d);
          rz += (dz / d) * (radius - d);
        } else {
          rx += radius;
        }
      }
    }
    rx = THREE.MathUtils.clamp(rx, -CITY_HALF + 8, CITY_HALF - 8);
    rz = THREE.MathUtils.clamp(rz, -CITY_HALF + 8, 162);
    return [rx, rz];
  }

  private fireWeapon(): void {
    const spec = WEAPONS[this.activeWeapon];
    if (this.reloading) return;
    if (this.mags[this.activeWeapon] <= 0) {
      this.startReload();
      return;
    }

    this.mags[this.activeWeapon] -= 1;
    this.fireCd = 1 / spec.fireRate;
    this.localMuzzle = 1.0;
    this.audio.playShot(this.activeWeapon, 1.0);

    const cp = this.camera.position;
    this.camera.getWorldDirection(this._dir).normalize();
    const ads = this.rightMouseDown || this.mobile.ads;
    const spread = spec.spreadBase * (ads ? spec.spreadAdsMult : 1);

    this.localRig.getMuzzleWorldPos(this._v1);
    const ox = this._v1.x;
    const oy = this._v1.y;
    const oz = this._v1.z;

    for (let p = 0; p < spec.pellets; p++) {
      this._v2.copy(this._dir);
      this._v2.x += (Math.random() - 0.5) * 2 * spread;
      this._v2.y += (Math.random() - 0.5) * 2 * spread;
      this._v2.normalize();

      let maxD = spec.range;
      for (const c of this.city.colliders) {
        const t = rayBox(cp.x, cp.y, cp.z, this._v2.x, this._v2.y, this._v2.z, c, maxD);
        if (t !== null && t < maxD) maxD = t;
      }

      // Check NPC enemies
      let hitNpc: NpcEnemy | null = null;
      let hitRemote: RemotePlayer | null = null;
      let hitHead = false;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const th = raySphere(cp.x, cp.y, cp.z, this._v2.x, this._v2.y, this._v2.z, e.x, 1.65, e.z, 0.28, maxD);
        if (th !== null) {
          maxD = th;
          hitNpc = e;
          hitHead = true;
          continue;
        }
        const tb = raySphere(cp.x, cp.y, cp.z, this._v2.x, this._v2.y, this._v2.z, e.x, 1.05, e.z, 0.58, maxD);
        if (tb !== null) {
          maxD = tb;
          hitNpc = e;
          hitHead = false;
        }
      }

      // Check online remote players (when PvP enabled)
      if (this.pvpEnabled) {
        for (const rp of this.remotePlayers.values()) {
          if (!rp.alive || rp.inVehicleId) continue;
          const th = raySphere(cp.x, cp.y, cp.z, this._v2.x, this._v2.y, this._v2.z, rp.x, rp.y + 1.65, rp.z, 0.28, maxD);
          if (th !== null) {
            maxD = th;
            hitRemote = rp;
            hitNpc = null;
            hitHead = true;
            continue;
          }
          const tb = raySphere(cp.x, cp.y, cp.z, this._v2.x, this._v2.y, this._v2.z, rp.x, rp.y + 1.05, rp.z, 0.58, maxD);
          if (tb !== null) {
            maxD = tb;
            hitRemote = rp;
            hitNpc = null;
            hitHead = false;
          }
        }
      }

      const ex = cp.x + this._v2.x * maxD;
      const ey = cp.y + this._v2.y * maxD;
      const ez = cp.z + this._v2.z * maxD;
      this.spawnTracer(ox, oy, oz, ex, ey, ez, '#ffd485');
      this.spawnPuff(ex, ey, ez, hitNpc || hitRemote ? '#e03131' : '#d8d2c8');

      if (hitNpc) {
        const dmg = Math.round(spec.damage * (hitHead ? spec.headshotMult : 1));
        hitNpc.hp -= dmg;
        this.hitMarker = hitHead ? 'head' : 'body';
        this.hitMarkerTimer = 0.22;
        this.audio.playHit(hitHead);
        if (hitNpc.hp <= 0) {
          hitNpc.alive = false;
          hitNpc.rig.root.visible = false;
          this.kills += 1;
          this.cash += 250;
          this.xp += 60;
          this.hitMarker = 'kill';
          if (this.wantedStars < 3) {
            this.wantedStars += 1;
            this.wantedDecayTimer = 26;
          }
          this.pushFeed(hitNpc.isPolice ? 'Officer down (+$250)' : 'Syndicate eliminated (+$250)', 'kill');
          if (this.mission && this.mission.kind === 'eliminate') {
            this.mission.progress += 1;
            if (this.mission.progress >= this.mission.goal) this.completeMission();
          }
        }
      } else if (hitRemote) {
        const dmg = Math.round(spec.damage * (hitHead ? spec.headshotMult : 1));
        this.net.send({ type: 'player:hit', targetId: hitRemote.id, weapon: this.activeWeapon, damage: dmg, headshot: hitHead });
      }
    }

    this.net.send({
      type: 'player:shoot',
      weapon: this.activeWeapon,
      ox, oy, oz,
      dx: this._dir.x, dy: this._dir.y, dz: this._dir.z,
    });
    this.recoil = Math.min(0.08, this.recoil + spec.recoil);
    this.ppitch = THREE.MathUtils.clamp(this.ppitch - spec.recoil * 0.4, -0.75, 0.7);
  }

  private spawnTracer(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, hex: string): void {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x1, y1, z1),
      new THREE.Vector3(x2, y2, z2),
    ]);
    const mat = new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.fxGroup.add(line);
    this.tracers.push({ line, mat, life: 0.08 });
  }

  private spawnPuff(x: number, y: number, z: number, hex: string): void {
    const mat = new THREE.SpriteMaterial({
      map: this.textures.smokeSprite,
      color: hex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(0.35, 0.35, 1);
    this.fxGroup.add(sprite);
    this.puffs.push({ sprite, mat, vx: (Math.random() - 0.5) * 1.4, vy: 1 + Math.random(), vz: (Math.random() - 0.5) * 1.4, life: 0.32, maxLife: 0.32 });
  }

  private updateDriving(dt: number, car: DrivableCar): void {
    const accel = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.mobile.moveY < -0.25 ? 1 : 0;
    const brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.mobile.moveY > 0.25 ? 1 : 0;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.mobile.moveX < -0.25 ? 1 : 0;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.mobile.moveX > 0.25 ? 1 : 0;
    const drift = this.keys.has('Space');
    const useNitro = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && accel > 0 && this.nitro > 4;

    const topSpeed = (car.kind === 'coupe' ? 42 : car.kind === 'suv' || car.kind === 'patrol' ? 32 : 36) + (useNitro ? 14 : 0);
    if (useNitro) this.nitro = Math.max(0, this.nitro - dt * 28);
    else this.nitro = Math.min(100, this.nitro + dt * 11);

    if (accel) car.speed += (useNitro ? 34 : 21) * dt;
    else if (brake) car.speed -= (car.speed > 1 ? 30 : 12) * dt;
    else car.speed = THREE.MathUtils.damp(car.speed, 0, 2.2, dt);

    if (drift) car.speed = THREE.MathUtils.damp(car.speed, 0, 1.8, dt);
    car.speed = THREE.MathUtils.clamp(car.speed, -12, topSpeed);

    const steerDir = left - right;
    const turnRate = (drift ? 2.6 : 1.95) * THREE.MathUtils.clamp(Math.abs(car.speed) / 9, 0, 1) * (car.speed >= -0.2 ? 1 : -1);
    car.yaw += steerDir * turnRate * dt;
    car.steerVisual = THREE.MathUtils.damp(car.steerVisual, steerDir * 0.42, 10, dt);

    const nx = car.x + Math.sin(car.yaw) * car.speed * dt;
    const nz = car.z + Math.cos(car.yaw) * car.speed * dt;
    const [rx, rz] = this.resolveCollisions(nx, nz, car.rig.halfW + 0.5);
    if (Math.hypot(rx - nx, rz - nz) > 0.08 && Math.abs(car.speed) > 8) {
      car.speed *= -0.35;
      this.audio.playImpact();
    }
    car.x = rx;
    car.z = rz;
    car.wheelSpin = (car.speed * dt) / 0.36;
    car.rig.setBraking(brake > 0 && car.speed > 1);
    car.rig.setWheelMotion(car.steerVisual, car.wheelSpin);

    if (drift && Math.abs(car.speed) > 10 && Math.random() < 0.45) {
      this.spawnPuff(car.x - Math.sin(car.yaw) * 1.8, 0.25, car.z - Math.cos(car.yaw) * 1.8, '#e8e4dc');
    }

    this.px = car.x;
    this.pz = car.z;
    this.py = 0.22;
    this.pyaw = car.yaw;
    this.audio.updateEngine(true, Math.abs(car.speed) / topSpeed, useNitro);

    this.net.send({
      type: 'vehicle:state',
      id: car.id,
      x: car.x,
      z: car.z,
      yaw: car.yaw,
      speed: car.speed,
      driverId: this.localId,
    });
  }

  private updateOnFoot(dt: number): void {
    const fwdX = Math.sin(this.pyaw);
    const fwdZ = Math.cos(this.pyaw);
    const rightX = Math.cos(this.pyaw);
    const rightZ = -Math.sin(this.pyaw);

    let mf = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
             (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
             this.mobile.moveY;
    let mr = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
             (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) +
             this.mobile.moveX;
    const len = Math.hypot(mf, mr);
    if (len > 1) {
      mf /= len;
      mr /= len;
    }

    if (this.phase === 'skydiving') {
      if (!this.chuteOpen && this.py < 24) this.chuteOpen = true;
      this.localRig.setParachute(this.chuteOpen);
      const hs = this.chuteOpen ? 16 : 22;
      this.px += (fwdX * mf - rightX * mr) * hs * dt;
      this.pz += (fwdZ * mf - rightZ * mr) * hs * dt;
      this.py -= (this.chuteOpen ? 8.5 : 24) * dt;
      if (this.py <= 0.22) {
        this.py = 0.22;
        this.chuteOpen = false;
        this.localRig.setParachute(false);
        this.phase = 'playing';
        this.spawnPuff(this.px, 0.3, this.pz, '#d8cfb8');
      }
      return;
    }

    const sprint = !this.rightMouseDown && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
    const crouch = this.keys.has('KeyC');
    const spd = crouch ? 3.8 : sprint ? 9.2 : 6.4;
    this.pvx = THREE.MathUtils.damp(this.pvx, (fwdX * mf - rightX * mr) * spd, 12, dt);
    this.pvz = THREE.MathUtils.damp(this.pvz, (fwdZ * mf - rightZ * mr) * spd, 12, dt);
    const [rx, rz] = this.resolveCollisions(this.px + this.pvx * dt, this.pz + this.pvz * dt, 0.48);
    this.px = rx;
    this.pz = rz;
    this.pSpeed = Math.hypot(this.pvx, this.pvz);

    if (this.airborne || this.py > 0.26) {
      this.pvy -= 20 * dt;
      this.py += this.pvy * dt;
      if (this.py <= 0.22) {
        this.py = 0.22;
        this.pvy = 0;
        this.airborne = false;
      }
    }

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        const spec = WEAPONS[this.activeWeapon];
        const take = Math.min(spec.magSize - this.mags[this.activeWeapon], this.reserves[this.activeWeapon]);
        this.mags[this.activeWeapon] += take;
        this.reserves[this.activeWeapon] -= take;
      }
    }

    this.fireCd = Math.max(0, this.fireCd - dt);
    this.recoil = THREE.MathUtils.damp(this.recoil, 0, 12, dt);
    if ((this.mouseDown || this.mobile.firing) && this.fireCd <= 0) {
      this.fireWeapon();
      if (!WEAPONS[this.activeWeapon].auto) this.mouseDown = false;
    }
    this.audio.updateEngine(false, 0, false);
  }

  private updateMissionAndAi(dt: number): void {
    if (this.phase !== 'playing') return;

    // Context prompt
    if (this.drivingCarId) {
      this.promptText = '[F] Exit vehicle · [Space] Drift · [Shift] Nitro';
    } else {
      let nearCar: DrivableCar | null = null;
      for (const v of this.vehicles.values()) {
        if (Math.hypot(v.x - this.px, v.z - this.pz) < 4.6) {
          nearCar = v;
          break;
        }
      }
      this.promptText = nearCar ? `[F] Drive ${nearCar.rig.name}` : null;
    }

    // Active Mission Progress
    if (this.mission) {
      if (this.mission.timerSec !== null) {
        this.mission.timerSec -= dt;
        if (this.mission.timerSec <= 0) {
          this.missionBanner = 'Mission Failed · Retrying';
          this.missionBannerTimer = 2.4;
          this.startNextMission();
          return;
        }
      }

      if (this.mission.kind === 'deliver' || this.mission.kind === 'escape') {
        const d = Math.hypot(this.px - this.mission.targetX, this.pz - this.mission.targetZ);
        if (d < 8.5) this.completeMission();
      } else if (this.mission.kind === 'collect') {
        for (const c of this.crates) {
          if (c.collected) continue;
          c.mesh.rotation.y += dt * 1.3;
          if (Math.hypot(this.px - c.x, this.pz - c.z) < 4.2) {
            c.collected = true;
            c.mesh.visible = false;
            this.mission.progress += 1;
            this.audio.playMissionChime();
            this.pushFeed(`Crate collected (${this.mission.progress}/${this.mission.goal})`, 'mission');
            const next = this.crates.find((x) => !x.collected);
            if (next) this.city.setWaypoint(next.x, next.z, true, '#f5b041');
            if (this.mission.progress >= this.mission.goal) this.completeMission();
          }
        }
      }
    }

    // Wanted Star Decay
    if (this.wantedStars > 0) {
      this.wantedDecayTimer -= dt;
      if (this.wantedDecayTimer <= 0) {
        this.wantedStars -= 1;
        this.wantedDecayTimer = 20;
      }
    }

    // Syndicate Guards / Officers AI
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = this.px - e.x;
      const dz = this.pz - e.z;
      const dist = Math.hypot(dx, dz) || 1;
      e.yaw = Math.atan2(dx, dz);
      e.muzzleFlash = Math.max(0, e.muzzleFlash - dt * 10);

      if (dist > 14 && dist < 55) {
        e.x += (dx / dist) * 3.4 * dt;
        e.z += (dz / dist) * 3.4 * dt;
      }
      e.rig.root.position.set(e.x, 0.22, e.z);
      e.rig.root.rotation.y = e.yaw;
      e.rig.animate({
        dt,
        moveSpeed: dist > 14 && dist < 55 ? 3.4 : 0,
        crouching: false,
        aiming: dist < 48,
        skydiving: false,
        chuteOpen: false,
        pitch: 0,
        time: this.elapsed,
        muzzleFlash: e.muzzleFlash,
        visible: true,
      });

      if (dist < 44) {
        e.shootTimer -= dt;
        if (e.shootTimer <= 0) {
          e.shootTimer = 0.85 + Math.random() * 0.7;
          e.muzzleFlash = 1.0;
          this.audio.playShot('rifle', 0.45);
          this.spawnTracer(e.x, 1.4, e.z, this.px, this.py + 1.1, this.pz, '#ff7b54');
          if (Math.random() < (this.drivingCarId ? 0.22 : 0.4)) {
            this.takeLocalDamage(this.drivingCarId ? 5 : 9);
          }
        }
      }
    }

    // Police Interceptor SUV AI chasing player when Wanted > 0
    for (const v of this.vehicles.values()) {
      if (!v.isPolice || v.driverId === this.localId) continue;
      v.rig.setSiren(this.wantedStars > 0, this.elapsed);
      if (this.wantedStars > 0) {
        const dx = this.px - v.x;
        const dz = this.pz - v.z;
        const dist = Math.hypot(dx, dz) || 1;
        const targetYaw = Math.atan2(dx, dz);
        const diff = Math.atan2(Math.sin(targetYaw - v.yaw), Math.cos(targetYaw - v.yaw));
        v.yaw += THREE.MathUtils.clamp(diff, -1.6 * dt, 1.6 * dt);
        v.speed = dist > 16 ? 18 : 6;
        const [rx, rz] = this.resolveCollisions(v.x + Math.sin(v.yaw) * v.speed * dt, v.z + Math.cos(v.yaw) * v.speed * dt, 2.2);
        v.x = rx;
        v.z = rz;
        v.rig.setWheelMotion(0, (v.speed * dt) / 0.4);
      }
    }
  }

  private takeLocalDamage(amount: number): void {
    if (this.phase !== 'playing') return;
    this.damageFlash = 0.55;
    const absorb = Math.min(this.armor, Math.round(amount * 0.5));
    this.armor -= absorb;
    this.hp = Math.max(0, this.hp - (amount - absorb));
    if (this.hp <= 0) this.triggerWasted();
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'title') {
      const a = this.elapsed * 0.14;
      this._v1.set(Math.cos(a) * 68, 28 + Math.sin(this.elapsed * 0.3) * 4, Math.sin(a) * 68);
      this.camPos.lerp(this._v1, 1 - Math.exp(-3 * dt));
      this.camLook.set(-10, 6, 15);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.drivingCarId) {
      const car = this.vehicles.get(this.drivingCarId);
      if (car) {
        const fx = Math.sin(car.yaw);
        const fz = Math.cos(car.yaw);
        this._v1.set(car.x - fx * 8.2, 3.4, car.z - fz * 8.2);
        this.camPos.lerp(this._v1, 1 - Math.exp(-8.5 * dt));
        this._v2.set(car.x + fx * 10, 1.35, car.z + fz * 10);
        this.camLook.lerp(this._v2, 1 - Math.exp(-10 * dt));
        this.camera.position.copy(this.camPos);
        this.camera.lookAt(this.camLook);
        const fov = 62 + Math.min(18, Math.abs(car.speed) * 0.42);
        this.camFov = THREE.MathUtils.damp(this.camFov, fov, 5, dt);
        this.camera.fov = this.camFov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.phase === 'skydiving') {
      const fx = Math.sin(this.pyaw);
      const fz = Math.cos(this.pyaw);
      this._v1.set(this.px - fx * 8.5, this.py + 5.2, this.pz - fz * 8.5);
      this.camPos.lerp(this._v1, 1 - Math.exp(-8 * dt));
      this._v2.set(this.px + fx * 6, this.py - 3, this.pz + fz * 6);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this._v2);
      return;
    }

    // GTA Over-the-Shoulder Third-Person Camera
    const ads = this.rightMouseDown || this.mobile.ads;
    const isSniper = this.activeWeapon === 'sniper';
    const shoulder = ads ? 0.56 : 0.7;
    const dist = ads ? (isSniper ? 1.15 : 2.15) : 4.2;
    const effPitch = this.ppitch - this.recoil;
    const cp = Math.cos(effPitch);
    const fx = Math.sin(this.pyaw) * cp;
    const fy = -Math.sin(effPitch);
    const fz = Math.cos(this.pyaw) * cp;
    const rx = Math.cos(this.pyaw);
    const rz = -Math.sin(this.pyaw);

    const ax = this.px - rx * shoulder;
    const ay = this.py + 1.56;
    const az = this.pz - rz * shoulder;
    let safeDist = dist;
    for (const c of this.city.colliders) {
      const th = rayBox(ax, ay, az, -fx, -fy, -fz, c, dist);
      if (th !== null && th - 0.35 < safeDist) safeDist = Math.max(0.55, th - 0.35);
    }

    this._v1.set(ax - fx * safeDist, ay - fy * safeDist, az - fz * safeDist);
    this.camPos.lerp(this._v1, 1 - Math.exp(-16 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(ax + fx * 30, ay + fy * 30, az + fz * 30);

    const targetFov = ads ? (isSniper ? 26 : 44) : 64;
    this.camFov = THREE.MathUtils.damp(this.camFov, targetFov, 11, dt);
    this.camera.fov = this.camFov;
    this.camera.updateProjectionMatrix();

    this.sunLight.position.set(this.px - 95, 72, this.pz + 100);
    this.sunLight.target.position.set(this.px, 0, this.pz);
  }

  private updateFx(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.fxGroup.remove(t.line);
        t.line.geometry.dispose();
        t.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        t.mat.opacity = t.life / 0.08;
      }
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.fxGroup.remove(p.sprite);
        p.mat.dispose();
        this.puffs.splice(i, 1);
      } else {
        p.sprite.position.x += p.vx * dt;
        p.sprite.position.y += p.vy * dt;
        p.sprite.position.z += p.vz * dt;
        p.mat.opacity = (p.life / p.maxLife) * 0.55;
      }
    }
    for (let i = this.killFeed.length - 1; i >= 0; i--) {
      this.killFeed[i].age += dt;
      if (this.killFeed[i].age > 5.0) this.killFeed.splice(i, 1);
    }
  }

  private tick = (): void => {
    if (this.destroyed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    if (this.missionBannerTimer > 0) {
      this.missionBannerTimer -= dt;
      if (this.missionBannerTimer <= 0) this.missionBanner = null;
    }
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
    }
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.1);

    if (this.phase === 'wasted') {
      this.wastedTimer -= dt;
      if (this.wastedTimer <= 0) this.respawnLocal();
    }

    this.city.update(this.elapsed);

    if (this.phase === 'playing' || this.phase === 'skydiving') {
      if (this.drivingCarId) {
        const car = this.vehicles.get(this.drivingCarId);
        if (car) this.updateDriving(dt, car);
      } else {
        this.updateOnFoot(dt);
      }
      this.updateMissionAndAi(dt);
    }

    // Update local player rig
    this.localMuzzle = Math.max(0, this.localMuzzle - dt * 11);
    this.localRig.root.position.set(this.px, this.py, this.pz);
    this.localRig.root.rotation.y = this.pyaw;
    this.localRig.animate({
      dt,
      moveSpeed: this.pSpeed,
      crouching: this.keys.has('KeyC'),
      aiming: this.phase === 'playing' && !this.drivingCarId && (this.rightMouseDown || this.mouseDown || this.mobile.ads),
      skydiving: this.phase === 'skydiving',
      chuteOpen: this.chuteOpen,
      pitch: this.ppitch,
      time: this.elapsed,
      muzzleFlash: this.localMuzzle,
      visible: !this.drivingCarId && this.phase !== 'wasted',
    });

    // Update vehicles (interpolate remote-driven cars)
    for (const v of this.vehicles.values()) {
      if (v.driverId !== this.localId && !v.isPolice) {
        v.x = THREE.MathUtils.damp(v.x, v.tx, 10, dt);
        v.z = THREE.MathUtils.damp(v.z, v.tz, 10, dt);
        v.yaw = THREE.MathUtils.damp(v.yaw, v.tyaw, 10, dt);
      }
      v.rig.root.position.set(v.x, 0.04, v.z);
      v.rig.root.rotation.y = v.yaw;
    }

    // Update remote friends
    for (const rp of this.remotePlayers.values()) {
      rp.x = THREE.MathUtils.damp(rp.x, rp.tx, 10, dt);
      rp.y = THREE.MathUtils.damp(rp.y, rp.ty, 10, dt);
      rp.z = THREE.MathUtils.damp(rp.z, rp.tz, 10, dt);
      rp.yaw = THREE.MathUtils.damp(rp.yaw, rp.tyaw, 12, dt);
      rp.pitch = THREE.MathUtils.damp(rp.pitch, rp.tpitch, 12, dt);
      rp.muzzleFlash = Math.max(0, rp.muzzleFlash - dt * 11);
      rp.rig.root.position.set(rp.x, rp.y, rp.z);
      rp.rig.root.rotation.y = rp.yaw;
      rp.rig.animate({
        dt,
        moveSpeed: rp.moveSpeed,
        crouching: rp.crouching,
        aiming: rp.aiming,
        skydiving: rp.skydiving,
        chuteOpen: rp.chuteOpen,
        pitch: rp.pitch,
        time: this.elapsed,
        muzzleFlash: rp.muzzleFlash,
        visible: rp.alive && !rp.inVehicleId,
      });
    }

    // Network sync 20Hz
    this.syncAccum += dt;
    if (this.syncAccum >= 0.05 && this.phase !== 'title') {
      this.syncAccum = 0;
      this.net.send({
        type: 'player:state',
        x: this.px, y: this.py, z: this.pz, yaw: this.pyaw, pitch: this.ppitch,
        moveSpeed: this.pSpeed, crouching: this.keys.has('KeyC'),
        aiming: this.rightMouseDown || this.mouseDown,
        skydiving: this.phase === 'skydiving', chuteOpen: this.chuteOpen,
        inVehicleId: this.drivingCarId, weapon: this.activeWeapon,
      });
    }

    this.updateCamera(dt);
    this.updateFx(dt);
    this.renderer.render(this.scene, this.camera);

    this.hudAccum += dt;
    if (this.hudAccum >= 0.08) {
      this.hudAccum = 0;
      this.emitHud();
    }

    this.scheduleNextTick();
  };

  private scheduleNextTick(): void {
    if (this.destroyed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.destroyed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        if (sync && gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private emitHud(): void {
    const car = this.drivingCarId ? this.vehicles.get(this.drivingCarId) : null;
    const entities: MinimapEntity[] = [
      { x: this.px, z: this.pz, yaw: this.pyaw, kind: 'player' },
    ];
    for (const v of this.vehicles.values()) {
      if (v.id === this.drivingCarId) continue;
      entities.push({ x: v.x, z: v.z, yaw: v.yaw, kind: v.isPolice ? 'police' : 'car' });
    }
    for (const rp of this.remotePlayers.values()) {
      if (!rp.alive) continue;
      entities.push({ x: rp.x, z: rp.z, yaw: rp.yaw, kind: 'friend', color: rp.color });
    }
    for (const e of this.enemies) {
      if (!e.alive) continue;
      entities.push({ x: e.x, z: e.z, yaw: e.yaw, kind: 'enemy' });
    }
    for (const c of this.crates) {
      if (!c.collected) entities.push({ x: c.x, z: c.z, yaw: 0, kind: 'crate' });
    }
    if (this.mission && (this.mission.kind === 'deliver' || this.mission.kind === 'escape')) {
      entities.push({ x: this.mission.targetX, z: this.mission.targetZ, yaw: 0, kind: 'waypoint' });
    }

    this.onHud({
      phase: this.phase,
      hp: Math.round(this.hp),
      maxHp: 100,
      armor: Math.round(this.armor),
      maxArmor: 100,
      cash: this.cash,
      xp: this.xp,
      wantedStars: this.wantedStars,
      kills: this.kills,
      missionsCompleted: this.missionsCompleted,
      inVehicle: Boolean(car),
      vehicleName: car?.rig.name ?? '',
      speedKmh: car ? Math.round(Math.abs(car.speed) * 4.4) : 0,
      nitro: Math.round(this.nitro),
      activeWeapon: this.activeWeapon,
      ammoMag: this.mags[this.activeWeapon],
      ammoReserve: this.reserves[this.activeWeapon],
      reloading: this.reloading,
      ads: this.rightMouseDown || this.mobile.ads,
      crosshairSpread: (this.rightMouseDown ? 4 : 9) + (this.pSpeed > 1 ? 6 : 0) + this.recoil * 180,
      hitMarker: this.hitMarker,
      damageFlash: this.damageFlash,
      altitude: Math.max(0, Math.round(this.py)),
      chuteOpen: this.chuteOpen,
      promptText: this.promptText,
      mission: this.mission ? { ...this.mission } : null,
      missionBanner: this.missionBanner,
      playerX: this.px,
      playerZ: this.pz,
      playerYaw: this.pyaw,
      worldHalf: CITY_HALF,
      minimapEntities: entities,
      roomCode: this.roomCode,
      onlineCount: 1 + this.remotePlayers.size,
      muted: this.audio.isMuted(),
      pointerLocked: this.pointerLocked,
      pvpEnabled: this.pvpEnabled,
      killFeed: [...this.killFeed],
      streetName: this.city.getDistrictAt(this.px, this.pz),
      wastedTimer: this.wastedTimer,
    });
  }

  public destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.unsubNet?.();
    window.removeEventListener('resize', this.onResizeB);
    window.removeEventListener('keydown', this.onKeyDownB);
    window.removeEventListener('keyup', this.onKeyUpB);
    window.removeEventListener('mousemove', this.onMouseMoveB);
    window.removeEventListener('mouseup', this.onMouseUpB);
    window.removeEventListener('blur', this.onBlurB);
    document.removeEventListener('pointerlockchange', this.onPointerLockB);
    this.clearMissionEntities();
    this.clearRemotePlayers();
    for (const v of this.vehicles.values()) v.rig.dispose();
    this.vehicles.clear();
    this.localRig.dispose();
    this.city.dispose();
    this.textures.disposeAll();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
