import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  C2SMsg,
  NetPlayerState,
  NetVehicleState,
  PublicCitySummary,
  S2CMsg,
} from './src/city/protocol';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const PLAYER_COLORS = ['#38bdf8', '#f59e0b', '#34d399', '#e879f9', '#fb7185', '#a3e635', '#f97316', '#60a5fa'];

function createInitialVehicles(): Map<string, NetVehicleState> {
  const list: NetVehicleState[] = [
    { id: 'car_1', kind: 'coupe', paint: '#c82333', x: -30, z: 18, yaw: Math.PI / 2, speed: 0, driverId: null },
    { id: 'car_2', kind: 'coupe', paint: '#e08e2f', x: -18, z: 4, yaw: Math.PI / 2, speed: 0, driverId: null },
    { id: 'car_3', kind: 'suv', paint: '#1f2937', x: 18, z: 4, yaw: -Math.PI / 2, speed: 0, driverId: null },
    { id: 'car_4', kind: 'sedan', paint: '#335c81', x: 0, z: -34, yaw: 0, speed: 0, driverId: null },
    { id: 'car_5', kind: 'coupe', paint: '#1d4ed8', x: -60, z: 40, yaw: 0, speed: 0, driverId: null },
    { id: 'car_6', kind: 'suv', paint: '#e2e8f0', x: 60, z: 32, yaw: Math.PI, speed: 0, driverId: null },
    { id: 'car_7', kind: 'sedan', paint: '#475569', x: -95, z: 102, yaw: Math.PI / 2, speed: 0, driverId: null },
    { id: 'car_8', kind: 'coupe', paint: '#15803d', x: 60, z: -60, yaw: 0, speed: 0, driverId: null },
  ];
  const map = new Map<string, NetVehicleState>();
  for (const v of list) map.set(v.id, v);
  return map;
}

interface ClientConn {
  id: string;
  name: string;
  ws: WebSocket;
  cityCode: string | null;
}

interface CityRoom {
  code: string;
  isPublic: boolean;
  pvpEnabled: boolean;
  hostId: string;
  players: Map<string, NetPlayerState>;
  vehicles: Map<string, NetVehicleState>;
}

const clients = new Map<string, ClientConn>();
const cities = new Map<string, CityRoom>();

let seq = 1;
const makeId = () => `u${seq++}_${Math.random().toString(36).slice(2, 6)}`;

function makeCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 40; i++) {
    let s = '';
    for (let j = 0; j < 4; j++) s += chars[Math.floor(Math.random() * chars.length)];
    if (!cities.has(s)) return s;
  }
  return 'LS01';
}

function cleanName(raw: string): string {
  return String(raw || '').replace(/[^\w\s-]/g, '').trim().slice(0, 14) || 'Player';
}

function send(ws: WebSocket, msg: S2CMsg): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(city: CityRoom, msg: S2CMsg, excludeId?: string): void {
  for (const pid of city.players.keys()) {
    if (pid === excludeId) continue;
    const c = clients.get(pid);
    if (c) send(c.ws, msg);
  }
}

function listPublicCities(): PublicCitySummary[] {
  const out: PublicCitySummary[] = [];
  for (const city of cities.values()) {
    if (!city.isPublic || city.players.size === 0) continue;
    const host = city.players.get(city.hostId) ?? Array.from(city.players.values())[0];
    out.push({
      code: city.code,
      hostName: host?.name ?? 'Host',
      playerCount: city.players.size,
      maxPlayers: 8,
      pvpEnabled: city.pvpEnabled,
    });
  }
  return out;
}

function broadcastList(): void {
  const msg: S2CMsg = { type: 'city:list', cities: listPublicCities() };
  for (const c of clients.values()) {
    if (!c.cityCode) send(c.ws, msg);
  }
}

function leaveCity(conn: ClientConn): void {
  if (!conn.cityCode) return;
  const city = cities.get(conn.cityCode);
  conn.cityCode = null;
  if (!city) return;

  const p = city.players.get(conn.id);
  city.players.delete(conn.id);
  // Release any car this player was driving
  for (const v of city.vehicles.values()) {
    if (v.driverId === conn.id) v.driverId = null;
  }

  if (city.players.size === 0) {
    cities.delete(city.code);
  } else {
    if (city.hostId === conn.id) {
      city.hostId = Array.from(city.players.keys())[0];
    }
    if (p) broadcast(city, { type: 'player:left', id: p.id, name: p.name });
  }
  broadcastList();
}

function joinCity(conn: ClientConn, city: CityRoom, name: string): void {
  leaveCity(conn);
  conn.name = cleanName(name);
  const color = PLAYER_COLORS[city.players.size % PLAYER_COLORS.length];
  const player: NetPlayerState = {
    id: conn.id,
    name: conn.name,
    color,
    x: -30 + (Math.random() - 0.5) * 6,
    y: 0.22,
    z: 28 + (Math.random() - 0.5) * 4,
    yaw: Math.PI,
    pitch: 0,
    moveSpeed: 0,
    crouching: false,
    aiming: false,
    skydiving: false,
    chuteOpen: false,
    inVehicleId: null,
    weapon: 'rifle',
    hp: 100,
    armor: 50,
    alive: true,
  };
  city.players.set(conn.id, player);
  conn.cityCode = city.code;

  send(conn.ws, {
    type: 'city:joined',
    code: city.code,
    hostId: city.hostId,
    pvpEnabled: city.pvpEnabled,
    players: Array.from(city.players.values()),
    vehicles: Array.from(city.vehicles.values()),
  });
  broadcast(city, { type: 'player:joined', player }, conn.id);
  broadcastList();
}

// 10Hz real-time open-world state broadcast
setInterval(() => {
  for (const city of cities.values()) {
    if (city.players.size === 0) continue;
    broadcast(city, {
      type: 'city:sync',
      code: city.code,
      hostId: city.hostId,
      pvpEnabled: city.pvpEnabled,
      players: Array.from(city.players.values()),
      vehicles: Array.from(city.vehicles.values()),
    });
  }
}, 100);

async function bootstrap() {
  const app = express();
  app.use(express.json());
  app.get('/api/health', (_req, res) => res.json({ ok: true, cities: cities.size, players: clients.size }));
  app.get('/api/cities', (_req, res) => res.json({ cities: listPublicCities() }));

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const dist = path.resolve(__dirname, 'dist');
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const conn: ClientConn = { id: makeId(), name: 'Player', ws, cityCode: null };
    clients.set(conn.id, conn);
    send(ws, { type: 'connected', clientId: conn.id });
    send(ws, { type: 'city:list', cities: listPublicCities() });

    ws.on('message', (raw) => {
      let msg: C2SMsg;
      try {
        msg = JSON.parse(String(raw)) as C2SMsg;
      } catch {
        return;
      }

      if (msg.type === 'city:create') {
        const code = makeCode();
        const city: CityRoom = {
          code,
          isPublic: msg.isPublic,
          pvpEnabled: Boolean(msg.pvpEnabled),
          hostId: conn.id,
          players: new Map(),
          vehicles: createInitialVehicles(),
        };
        cities.set(code, city);
        joinCity(conn, city, msg.name);
        return;
      }

      if (msg.type === 'city:join') {
        const code = String(msg.code || '').toUpperCase().trim();
        const city = cities.get(code);
        if (!city) {
          send(ws, { type: 'error', message: `Squad code ${code} not found.` });
          return;
        }
        if (city.players.size >= 8) {
          send(ws, { type: 'error', message: `City ${code} is full (8/8).` });
          return;
        }
        joinCity(conn, city, msg.name);
        return;
      }

      if (msg.type === 'city:quick') {
        let target: CityRoom | undefined;
        for (const c of cities.values()) {
          if (c.isPublic && c.players.size < 8) {
            target = c;
            break;
          }
        }
        if (!target) {
          const code = makeCode();
          target = {
            code,
            isPublic: true,
            pvpEnabled: true,
            hostId: conn.id,
            players: new Map(),
            vehicles: createInitialVehicles(),
          };
          cities.set(code, target);
        }
        joinCity(conn, target, msg.name);
        return;
      }

      if (msg.type === 'city:leave') {
        leaveCity(conn);
        send(ws, { type: 'city:left' });
        send(ws, { type: 'city:list', cities: listPublicCities() });
        return;
      }

      const city = conn.cityCode ? cities.get(conn.cityCode) : undefined;
      if (!city) return;
      const p = city.players.get(conn.id);
      if (!p) return;

      if (msg.type === 'city:pvp' && city.hostId === conn.id) {
        city.pvpEnabled = msg.enabled;
        broadcastList();
        return;
      }

      if (msg.type === 'player:state') {
        p.x = msg.x;
        p.y = msg.y;
        p.z = msg.z;
        p.yaw = msg.yaw;
        p.pitch = msg.pitch;
        p.moveSpeed = msg.moveSpeed;
        p.crouching = msg.crouching;
        p.aiming = msg.aiming;
        p.skydiving = msg.skydiving;
        p.chuteOpen = msg.chuteOpen;
        p.inVehicleId = msg.inVehicleId;
        p.weapon = msg.weapon;
        return;
      }

      if (msg.type === 'vehicle:enter') {
        const v = city.vehicles.get(msg.id);
        if (v && (!v.driverId || v.driverId === conn.id)) {
          v.driverId = conn.id;
          p.inVehicleId = v.id;
        }
        return;
      }

      if (msg.type === 'vehicle:exit') {
        const v = city.vehicles.get(msg.id);
        if (v && v.driverId === conn.id) v.driverId = null;
        if (p.inVehicleId === msg.id) p.inVehicleId = null;
        return;
      }

      if (msg.type === 'vehicle:state') {
        const v = city.vehicles.get(msg.id);
        if (!v) return;
        if (v.driverId === conn.id || (!v.driverId && city.hostId === conn.id)) {
          v.x = msg.x;
          v.z = msg.z;
          v.yaw = msg.yaw;
          v.speed = msg.speed;
        }
        return;
      }

      if (msg.type === 'player:shoot') {
        broadcast(
          city,
          {
            type: 'player:shoot',
            id: conn.id,
            weapon: msg.weapon,
            ox: msg.ox,
            oy: msg.oy,
            oz: msg.oz,
            dx: msg.dx,
            dy: msg.dy,
            dz: msg.dz,
          },
          conn.id
        );
        return;
      }

      if (msg.type === 'player:hit') {
        if (!city.pvpEnabled) return;
        const target = city.players.get(msg.targetId);
        if (!target || !target.alive || target.id === conn.id) return;
        const dmg = Math.max(1, Math.min(180, Math.round(msg.damage)));
        const shieldTake = Math.min(target.armor, Math.round(dmg * 0.5));
        target.armor -= shieldTake;
        target.hp = Math.max(0, target.hp - (dmg - shieldTake));
        broadcast(city, {
          type: 'player:damaged',
          attackerId: conn.id,
          targetId: target.id,
          hp: target.hp,
          armor: target.armor,
          damage: dmg,
          headshot: msg.headshot,
        });
        if (target.hp <= 0) {
          target.alive = false;
          broadcast(city, {
            type: 'player:killed',
            killerName: p.name,
            victimId: target.id,
            victimName: target.name,
          });
        }
        return;
      }

      if (msg.type === 'player:respawn') {
        p.alive = true;
        p.hp = 100;
        p.armor = 50;
        return;
      }

      if (msg.type === 'mission:completed') {
        broadcast(city, {
          type: 'mission:notice',
          byName: p.name,
          title: msg.title,
          reward: msg.reward,
        });
      }
    });

    ws.on('close', () => {
      leaveCity(conn);
      clients.delete(conn.id);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Los Sol server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
