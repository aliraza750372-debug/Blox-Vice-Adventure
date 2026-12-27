export type GamePhase = 'title' | 'skydiving' | 'playing' | 'wasted';

export type WeaponId = 'rifle' | 'smg' | 'shotgun' | 'sniper';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  damage: number;
  headshotMult: number;
  fireRate: number;
  magSize: number;
  reserveMax: number;
  reloadTime: number;
  spreadBase: number;
  spreadAdsMult: number;
  pellets: number;
  range: number;
  recoil: number;
  auto: boolean;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  rifle: {
    id: 'rifle',
    name: 'Carbine Rifle',
    shortName: 'M4',
    damage: 28,
    headshotMult: 1.9,
    fireRate: 7.5,
    magSize: 30,
    reserveMax: 180,
    reloadTime: 1.5,
    spreadBase: 0.014,
    spreadAdsMult: 0.3,
    pellets: 1,
    range: 180,
    recoil: 0.01,
    auto: true,
  },
  smg: {
    id: 'smg',
    name: 'Compact SMG',
    shortName: 'MP5',
    damage: 18,
    headshotMult: 1.7,
    fireRate: 12,
    magSize: 32,
    reserveMax: 224,
    reloadTime: 1.2,
    spreadBase: 0.024,
    spreadAdsMult: 0.42,
    pellets: 1,
    range: 105,
    recoil: 0.008,
    auto: true,
  },
  shotgun: {
    id: 'shotgun',
    name: 'Pump Shotgun',
    shortName: 'SG',
    damage: 17,
    headshotMult: 1.4,
    fireRate: 1.35,
    magSize: 8,
    reserveMax: 48,
    reloadTime: 1.8,
    spreadBase: 0.085,
    spreadAdsMult: 0.72,
    pellets: 7,
    range: 46,
    recoil: 0.036,
    auto: false,
  },
  sniper: {
    id: 'sniper',
    name: 'Marksman Sniper',
    shortName: 'SR',
    damage: 86,
    headshotMult: 2.1,
    fireRate: 0.9,
    magSize: 5,
    reserveMax: 35,
    reloadTime: 2.1,
    spreadBase: 0.004,
    spreadAdsMult: 0.08,
    pellets: 1,
    range: 260,
    recoil: 0.042,
    auto: false,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['rifle', 'smg', 'shotgun', 'sniper'];

export type VehicleKind = 'coupe' | 'suv' | 'sedan' | 'patrol';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface MissionObjective {
  id: number;
  title: string;
  description: string;
  reward: number;
  kind: 'deliver' | 'eliminate' | 'collect' | 'escape';
  targetX: number;
  targetZ: number;
  progress: number;
  goal: number;
  timerSec: number | null;
}

export interface MinimapEntity {
  x: number;
  z: number;
  yaw: number;
  kind: 'player' | 'friend' | 'enemy' | 'police' | 'car' | 'crate' | 'waypoint';
  color?: string;
}

export interface KillFeedItem {
  id: number;
  text: string;
  tone: 'neutral' | 'mission' | 'wanted' | 'kill';
  age: number;
}

export interface CityHudSnapshot {
  phase: GamePhase;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  cash: number;
  xp: number;
  wantedStars: number; // 0..5
  kills: number;
  missionsCompleted: number;
  // Driving
  inVehicle: boolean;
  vehicleName: string;
  speedKmh: number;
  nitro: number;
  // On foot
  activeWeapon: WeaponId;
  ammoMag: number;
  ammoReserve: number;
  reloading: boolean;
  ads: boolean;
  crosshairSpread: number;
  hitMarker: 'none' | 'body' | 'head' | 'kill';
  damageFlash: number;
  // Skydiving
  altitude: number;
  chuteOpen: boolean;
  // Context prompt
  promptText: string | null;
  // Mission
  mission: MissionObjective | null;
  missionBanner: string | null;
  // Map / Radar
  playerX: number;
  playerZ: number;
  playerYaw: number;
  worldHalf: number;
  minimapEntities: MinimapEntity[];
  // Room / Friends
  roomCode: string | null;
  onlineCount: number;
  muted: boolean;
  pointerLocked: boolean;
  pvpEnabled: boolean;
  killFeed: KillFeedItem[];
  streetName: string;
  wastedTimer: number;
}
