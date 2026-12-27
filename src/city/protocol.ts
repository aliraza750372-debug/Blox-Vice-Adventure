import type { VehicleKind, WeaponId } from './types';

export interface PublicCitySummary {
  code: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  pvpEnabled: boolean;
}

export interface NetPlayerState {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  moveSpeed: number;
  crouching: boolean;
  aiming: boolean;
  skydiving: boolean;
  chuteOpen: boolean;
  inVehicleId: string | null;
  weapon: WeaponId;
  hp: number;
  armor: number;
  alive: boolean;
}

export interface NetVehicleState {
  id: string;
  kind: VehicleKind;
  paint: string;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  driverId: string | null;
}

export type C2SMsg =
  | { type: 'city:create'; name: string; isPublic: boolean; pvpEnabled?: boolean }
  | { type: 'city:join'; code: string; name: string }
  | { type: 'city:quick'; name: string }
  | { type: 'city:leave' }
  | { type: 'city:pvp'; enabled: boolean }
  | {
      type: 'player:state';
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      moveSpeed: number;
      crouching: boolean;
      aiming: boolean;
      skydiving: boolean;
      chuteOpen: boolean;
      inVehicleId: string | null;
      weapon: WeaponId;
    }
  | {
      type: 'vehicle:state';
      id: string;
      x: number;
      z: number;
      yaw: number;
      speed: number;
      driverId: string | null;
    }
  | { type: 'vehicle:enter'; id: string }
  | { type: 'vehicle:exit'; id: string }
  | {
      type: 'player:shoot';
      weapon: WeaponId;
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
    }
  | { type: 'player:hit'; targetId: string; weapon: WeaponId; damage: number; headshot: boolean }
  | { type: 'player:respawn' }
  | { type: 'mission:completed'; title: string; reward: number };

export type S2CMsg =
  | { type: 'connected'; clientId: string }
  | { type: 'error'; message: string }
  | { type: 'city:list'; cities: PublicCitySummary[] }
  | {
      type: 'city:joined';
      code: string;
      hostId: string;
      pvpEnabled: boolean;
      players: NetPlayerState[];
      vehicles: NetVehicleState[];
    }
  | { type: 'city:left' }
  | {
      type: 'city:sync';
      code: string;
      hostId: string;
      pvpEnabled: boolean;
      players: NetPlayerState[];
      vehicles: NetVehicleState[];
    }
  | { type: 'player:joined'; player: NetPlayerState }
  | { type: 'player:left'; id: string; name: string }
  | {
      type: 'player:shoot';
      id: string;
      weapon: WeaponId;
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
    }
  | {
      type: 'player:damaged';
      attackerId: string;
      targetId: string;
      hp: number;
      armor: number;
      damage: number;
      headshot: boolean;
    }
  | {
      type: 'player:killed';
      killerName: string;
      victimId: string;
      victimName: string;
    }
  | { type: 'mission:notice'; byName: string; title: string; reward: number };
