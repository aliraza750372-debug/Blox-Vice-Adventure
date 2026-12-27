import { useEffect, useRef, useState } from 'react';
import {
  Car,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  LogOut,
  MapPin,
  Plane,
  Play,
  Star,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LosSolEngine } from './city/engine';
import { CityNet } from './city/net';
import type { PublicCitySummary, S2CMsg } from './city/protocol';
import { type CityHudSnapshot, WEAPON_ORDER, WEAPONS } from './city/types';
import { CityMinimap } from './components/CityMinimap';

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LosSolEngine | null>(null);
  const netRef = useRef<CityNet | null>(null);

  const [connected, setConnected] = useState(false);
  const [hud, setHud] = useState<CityHudSnapshot | null>(null);
  const [publicCities, setPublicCities] = useState<PublicCitySummary[]>([]);
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('lossol_name') || `Player${Math.floor(100 + Math.random() * 899)}`;
    } catch {
      return 'Player';
    }
  });
  const [joinCode, setJoinCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [isTouch, setIsTouch] = useState(false);

  const joyRef = useRef<{ x: number; y: number } | null>(null);
  const lookRef = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    setIsTouch(window.matchMedia('(pointer: coarse)').matches);
  }, []);

  useEffect(() => {
    const net = new CityNet();
    netRef.current = net;
    const unsubStatus = net.onStatus((c) => setConnected(c));
    const unsubMsg = net.onMessage((msg: S2CMsg) => {
      if (msg.type === 'city:list') setPublicCities(msg.cities);
      else if (msg.type === 'error') setErrorMsg(msg.message);
    });
    net.connect();

    const params = new URLSearchParams(window.location.search);
    const invite = params.get('room');
    if (invite) setJoinCode(invite.toUpperCase().slice(0, 4));

    if (mountRef.current) {
      engineRef.current = new LosSolEngine(mountRef.current, net, (snap) => setHud(snap));
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH' && document.activeElement?.tagName !== 'INPUT') {
        setDockOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      unsubStatus();
      unsubMsg();
      engineRef.current?.destroy();
      engineRef.current = null;
      net.destroy();
      netRef.current = null;
    };
  }, []);

  const saveName = (v: string) => {
    setPlayerName(v);
    try {
      localStorage.setItem('lossol_name', v);
    } catch {
      // ignore
    }
  };

  const handleEnterCity = (dropIn: boolean, mode: 'quick' | 'private') => {
    setErrorMsg(null);
    if (mode === 'private') {
      netRef.current?.send({ type: 'city:create', name: playerName || 'Player', isPublic: false, pvpEnabled: true });
    } else {
      netRef.current?.send({ type: 'city:quick', name: playerName || 'Player' });
    }
    engineRef.current?.enterCity(dropIn);
  };

  const handleJoinCode = (code?: string) => {
    const clean = (code ?? joinCode).trim().toUpperCase();
    if (clean.length < 4) {
      setErrorMsg('Enter a 4-character invite code.');
      return;
    }
    setErrorMsg(null);
    netRef.current?.send({ type: 'city:join', code: clean, name: playerName || 'Player' });
    engineRef.current?.enterCity(false);
  };

  const handleCopyInvite = () => {
    if (!hud?.roomCode) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${hud.roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const inWorld = hud !== null && hud.phase !== 'title';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#10161d] text-[#f4f6f8]">
      {/* Isolated WebGL Canvas Container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Damage Edge Vignette */}
      {inWorld && hud && hud.damageFlash > 0.04 && (
        <div
          className="pointer-events-none absolute inset-0 z-10"
          style={{ boxShadow: `inset 0 0 110px rgba(220,38,38,${Math.min(0.7, hud.damageFlash * 0.65)})` }}
        />
      )}

      {/* Title & Free-Fire-Style Squad Invite Launch Overlay */}
      {(!hud || hud.phase === 'title') && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 bg-gradient-to-r from-[#0b0f16]/86 via-[#0b0f16]/44 to-transparent overflow-y-auto">
          <div className="pointer-events-auto flex items-center justify-between gap-4">
            <h1
              className="text-5xl sm:text-6xl font-bold tracking-tight text-white leading-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Los Sol
            </h1>
            <div className="flex items-center gap-3 text-xs text-slate-200">
              <span>{connected ? 'Online server ready' : 'Reconnecting'}</span>
              <span aria-hidden="true">·</span>
              <button
                onClick={() => engineRef.current?.toggleMute()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#121922]/85 border border-white/14 hover:bg-[#1c2633] cursor-pointer"
              >
                {hud?.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{hud?.muted ? 'Muted' : 'Audio'}</span>
              </button>
            </div>
          </div>

          <div className="pointer-events-auto max-w-xl space-y-5 my-auto py-4 animate-dz-in">
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-md">
              Explore a realistic golden-hour coastal city. Steal and drive clearcoat sports cars,
              complete missions, drop in by parachute, and invite anyone online using a squad code.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="ls-name" className="text-xs font-medium text-slate-300">
                Name
              </label>
              <input
                id="ls-name"
                type="text"
                maxLength={14}
                value={playerName}
                onChange={(e) => saveName(e.target.value)}
                className="w-48 px-3 py-2 text-sm rounded bg-[#101720]/90 border border-white/18 text-white focus:outline-none focus:border-[#f5b041]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => handleEnterCity(false, 'quick')}
                className="flex items-center gap-2 px-6 py-3 rounded-md bg-[#f5b041] hover:bg-[#f7be5e] text-[#11151b] font-bold text-sm cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Enter City</span>
              </button>
              <button
                onClick={() => handleEnterCity(true, 'quick')}
                className="flex items-center gap-2 px-4 py-3 rounded-md bg-[#162230]/90 hover:bg-[#1f3044] border border-white/18 text-white font-semibold text-sm cursor-pointer whitespace-nowrap"
              >
                <Plane className="w-4 h-4" />
                <span>Sky Drop</span>
              </button>
              <button
                onClick={() => handleEnterCity(false, 'private')}
                className="px-4 py-3 rounded-md bg-[#162230]/90 hover:bg-[#1f3044] border border-white/18 text-white font-semibold text-sm cursor-pointer whitespace-nowrap"
              >
                Create Friend City
              </button>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                maxLength={4}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="CODE"
                className="w-24 px-3 py-2.5 text-sm font-mono uppercase tracking-widest text-center rounded bg-[#101720]/90 border border-white/18 text-white focus:outline-none focus:border-[#38bdf8]"
              />
              <button
                onClick={() => handleJoinCode()}
                className="px-4 py-2.5 rounded bg-[#1c394d] hover:bg-[#254b66] border border-[#38bdf8]/40 text-white font-semibold text-sm cursor-pointer"
              >
                Join Squad
              </button>
              {errorMsg && <span className="text-xs text-rose-400">{errorMsg}</span>}
            </div>

            {/* Live Open Online Cities */}
            {publicCities.length > 0 && (
              <div className="max-w-md pt-2">
                <div className="text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>Open Online Cities</span>
                </div>
                <div className="divide-y divide-white/10 border border-white/12 rounded bg-[#0c1219]/85 overflow-hidden">
                  {publicCities.slice(0, 4).map((c) => (
                    <div key={c.code} className="flex items-center justify-between px-3 py-2 text-xs">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono font-bold text-[#f5b041]">{c.code}</span>
                        <span className="text-white">{c.hostName}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono tabular-nums text-slate-300">
                          {c.playerCount}/{c.maxPlayers}
                        </span>
                        <button
                          onClick={() => handleJoinCode(c.code)}
                          className="px-2.5 py-1 rounded bg-[#38bdf8]/20 hover:bg-[#38bdf8]/35 text-[#7dd3fc] font-semibold cursor-pointer"
                        >
                          Join
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pointer-events-auto text-xs text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
            <span>WASD Move / Drive</span>
            <span>·</span>
            <span>F Enter / Exit Car</span>
            <span>·</span>
            <span>Mouse Aim &amp; Shoot</span>
            <span>·</span>
            <span>Right-Click ADS</span>
            <span>·</span>
            <span>Space Jump / Drift</span>
            <span>·</span>
            <span>Shift Sprint / Nitro</span>
            <span>·</span>
            <span>P Sky Drop</span>
          </div>
        </div>
      )}

      {/* Active Open-World GTA HUD */}
      {inWorld && hud && (
        <>
          {/* Top-Center: Active Mission Objective */}
          {hud.mission && (
            <div className="pointer-events-none fixed top-4 left-1/2 -translate-x-1/2 z-20 max-w-sm w-[90vw]">
              <div className="px-4 py-2 rounded bg-[#0d131a]/88 border border-[#f5b041]/40 text-center">
                <div className="flex items-center justify-center gap-2 text-[11px] font-semibold text-[#f5b041]">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{hud.mission.title}</span>
                  {hud.mission.timerSec !== null && (
                    <span className="font-mono tabular-nums text-white ml-1">
                      {formatTimer(hud.mission.timerSec)}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-200 mt-0.5">
                  {hud.mission.description}
                  {hud.mission.goal > 1 ? ` (${hud.mission.progress}/${hud.mission.goal})` : ''}
                </div>
              </div>
            </div>
          )}

          {/* Top-Right: Cash, Wanted Stars, Squad Invite Code */}
          <div className="fixed top-4 right-4 z-20 flex flex-col items-end gap-2">
            <div className="flex items-center gap-3 px-3.5 py-2 rounded bg-[#0d131a]/86 border border-white/14">
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`w-3.5 h-3.5 ${n <= hud.wantedStars ? 'text-[#f5b041] fill-[#f5b041]' : 'text-white/20'}`}
                  />
                ))}
              </div>
              <span className="text-white/20">|</span>
              <span className="font-mono font-bold tabular-nums text-lg leading-none text-[#4ade80]">
                ${hud.cash.toLocaleString()}
              </span>
            </div>

            {hud.roomCode && (
              <button
                onClick={handleCopyInvite}
                className="flex items-center gap-2 px-3 py-1.5 rounded bg-[#0d131a]/86 border border-[#38bdf8]/40 text-xs text-white hover:bg-[#162230] cursor-pointer"
                title="Copy invite link so any friend can join your city"
              >
                <Users className="w-3.5 h-3.5 text-[#38bdf8]" />
                <span className="font-mono font-bold text-[#f5b041]">{hud.roomCode}</span>
                <span className="text-slate-300">{hud.onlineCount} online</span>
                <Copy className="w-3 h-3 text-slate-400" />
                <span>{copied ? 'Copied!' : 'Invite'}</span>
              </button>
            )}

            {/* Compact Activity / Kill Feed */}
            <div className="pointer-events-none flex flex-col items-end gap-1 max-w-[260px]">
              {hud.killFeed.map((kf) => (
                <div
                  key={kf.id}
                  className={`px-2.5 py-1 rounded bg-[#0d131a]/82 border text-[11px] ${
                    kf.tone === 'mission'
                      ? 'border-[#f5b041]/40 text-[#f5b041]'
                      : kf.tone === 'wanted'
                      ? 'border-sky-400/40 text-sky-300'
                      : kf.tone === 'kill'
                      ? 'border-rose-400/40 text-rose-200'
                      : 'border-white/12 text-slate-200'
                  }`}
                >
                  {kf.text}
                </div>
              ))}
            </div>
          </div>

          {/* Mission Complete / Banner */}
          {hud.missionBanner && (
            <div className="pointer-events-none fixed top-24 left-1/2 -translate-x-1/2 z-20">
              <div
                className="px-6 py-2 rounded bg-[#0d131a]/92 border border-[#f5b041]/60 text-2xl font-bold text-[#f5b041] tracking-wide"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {hud.missionBanner}
              </div>
            </div>
          )}

          {/* Skydiving Prompt */}
          {hud.phase === 'skydiving' && (
            <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2">
              <div className="px-4 py-1.5 rounded bg-[#0d131a]/88 border border-white/14 font-mono text-sm tabular-nums text-white">
                ALT {hud.altitude}m · {hud.chuteOpen ? 'Parachute Open' : 'Freefall'}
              </div>
              {!hud.chuteOpen && (
                <button
                  onClick={() => engineRef.current?.triggerAction('jump')}
                  className="px-5 py-2 rounded bg-[#f5b041] text-[#11151b] font-bold text-sm cursor-pointer"
                >
                  Open Parachute (Space)
                </button>
              )}
            </div>
          )}

          {/* Center Crosshair (On Foot Only) */}
          {hud.phase === 'playing' && !hud.inVehicle && (
            <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
              <div className="relative w-12 h-12 flex items-center justify-center">
                <span className="absolute w-[2px] h-2.5 bg-white/90" style={{ transform: `translateY(${-hud.crosshairSpread}px)` }} />
                <span className="absolute w-[2px] h-2.5 bg-white/90" style={{ transform: `translateY(${hud.crosshairSpread}px)` }} />
                <span className="absolute h-[2px] w-2.5 bg-white/90" style={{ transform: `translateX(${-hud.crosshairSpread}px)` }} />
                <span className="absolute h-[2px] w-2.5 bg-white/90" style={{ transform: `translateX(${hud.crosshairSpread}px)` }} />
                <span className="w-1 h-1 rounded-full bg-white" />
                {hud.hitMarker !== 'none' && (
                  <Crosshair
                    className={`absolute w-7 h-7 rotate-45 ${
                      hud.hitMarker === 'kill'
                        ? 'text-rose-500'
                        : hud.hitMarker === 'head'
                        ? 'text-amber-400'
                        : 'text-white'
                    }`}
                  />
                )}
              </div>
            </div>
          )}

          {/* Bottom-Left: GTA-Style City Radar Minimap + HP/Armor */}
          <div className="pointer-events-none fixed bottom-4 left-4 z-20">
            <CityMinimap hud={hud} />
          </div>

          {/* Bottom-Center: Context Prompt + Collapsible Dock */}
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5">
            {hud.promptText && hud.phase === 'playing' && (
              <div className="px-3.5 py-1.5 rounded bg-[#0d131a]/88 border border-white/18 text-xs font-medium text-white whitespace-nowrap">
                {hud.promptText}
              </div>
            )}
            <div className="hidden sm:flex flex-col items-center gap-1">
              <button
                onClick={() => setDockOpen((o) => !o)}
                className="px-2 py-0.5 rounded bg-[#0d131a]/80 border border-white/12 text-[10px] text-slate-300 flex items-center gap-1 cursor-pointer"
              >
                {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                <span>H</span>
              </button>
              {dockOpen && (
                <div className="flex items-center gap-2.5 px-3 py-1.5 rounded bg-[#0d131a]/86 border border-white/14 text-xs whitespace-nowrap">
                  <button onClick={() => engineRef.current?.triggerAction('drop')} className="text-slate-200 hover:text-white cursor-pointer">
                    Sky Drop (P)
                  </button>
                  <span className="text-white/20">|</span>
                  <button onClick={() => engineRef.current?.triggerAction('mission')} className="text-[#f5b041] hover:text-amber-300 cursor-pointer">
                    Next Mission
                  </button>
                  <span className="text-white/20">|</span>
                  <button onClick={() => engineRef.current?.toggleMute()} className="text-slate-200 hover:text-white cursor-pointer">
                    {hud.muted ? 'Unmute' : 'Mute'}
                  </button>
                  <span className="text-white/20">|</span>
                  <button
                    onClick={() => {
                      netRef.current?.send({ type: 'city:leave' });
                      window.location.reload();
                    }}
                    className="text-rose-300 hover:text-rose-200 flex items-center gap-1 cursor-pointer"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>Menu</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Bottom-Right: Speedometer (Driving) OR Weapons & Ammo (On Foot) */}
          <div className="fixed bottom-4 right-4 z-20 flex flex-col items-end gap-2">
            {hud.inVehicle ? (
              <div className="px-4 py-3 rounded bg-[#0d131a]/88 border border-white/16 min-w-[168px] space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <Car className="w-3.5 h-3.5 text-[#f5b041]" />
                    <span>{hud.vehicleName}</span>
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5 justify-end">
                  <span className="font-mono font-bold tabular-nums text-4xl leading-none text-white">
                    {hud.speedKmh}
                  </span>
                  <span className="text-xs text-slate-400">km/h</span>
                </div>
                <div className="h-1.5 bg-white/10 rounded-sm overflow-hidden">
                  <div className="h-full bg-[#38bdf8]" style={{ width: `${hud.nitro}%` }} />
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-1">
                  {WEAPON_ORDER.map((wid, i) => (
                    <button
                      key={wid}
                      onClick={() => engineRef.current?.selectWeapon(wid)}
                      className={`px-2 py-1 rounded text-[11px] font-mono border cursor-pointer ${
                        hud.activeWeapon === wid
                          ? 'bg-[#f5b041] text-[#11151b] border-[#f5b041] font-bold'
                          : 'bg-[#0d131a]/82 text-slate-300 border-white/12'
                      }`}
                    >
                      {i + 1} {WEAPONS[wid].shortName}
                    </button>
                  ))}
                </div>
                <div className="pointer-events-none px-4 py-2 rounded bg-[#0d131a]/88 border border-white/14 flex items-baseline gap-3 min-w-[160px] justify-between">
                  <span className="text-xs text-slate-300">
                    {hud.reloading ? 'Reloading...' : WEAPONS[hud.activeWeapon].shortName}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-2xl leading-none text-white">
                    {hud.ammoMag}
                    <span className="text-sm text-slate-400 font-normal">/{hud.ammoReserve}</span>
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Wasted Respawn Overlay */}
          {hud.phase === 'wasted' && (
            <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/68">
              <div className="text-center space-y-2">
                <div
                  className="text-6xl font-bold text-rose-500 tracking-widest"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  WASTED
                </div>
                <div className="font-mono text-sm text-slate-300 tabular-nums">
                  Respawning in {hud.wastedTimer.toFixed(1)}s
                </div>
              </div>
            </div>
          )}

          {/* Mobile Touch Controls */}
          {isTouch && hud.phase === 'playing' && (
            <>
              <div
                className="fixed bottom-40 left-5 z-30 w-24 h-24 rounded-full border border-white/25 bg-[#0d131a]/40"
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  joyRef.current = { x: t.clientX, y: t.clientY };
                }}
                onTouchMove={(e) => {
                  if (!joyRef.current) return;
                  const t = e.touches[0];
                  engineRef.current?.setMobileInput({
                    moveX: Math.max(-1, Math.min(1, (t.clientX - joyRef.current.x) / 34)),
                    moveY: Math.max(-1, Math.min(1, (t.clientY - joyRef.current.y) / 34)),
                  });
                }}
                onTouchEnd={() => {
                  joyRef.current = null;
                  engineRef.current?.setMobileInput({ moveX: 0, moveY: 0 });
                }}
              />
              <div
                className="fixed inset-y-24 right-0 w-1/2 z-10"
                onTouchStart={(e) => {
                  const t = e.changedTouches[0];
                  lookRef.current = { id: t.identifier, x: t.clientX, y: t.clientY };
                }}
                onTouchMove={(e) => {
                  if (!lookRef.current) return;
                  for (let i = 0; i < e.changedTouches.length; i++) {
                    const t = e.changedTouches[i];
                    if (t.identifier === lookRef.current.id) {
                      engineRef.current?.lookDelta(t.clientX - lookRef.current.x, t.clientY - lookRef.current.y);
                      lookRef.current = { id: t.identifier, x: t.clientX, y: t.clientY };
                    }
                  }
                }}
                onTouchEnd={() => {
                  lookRef.current = null;
                }}
              />
              <div className="fixed bottom-32 right-5 z-30 flex items-center gap-2">
                <button
                  onTouchStart={() => engineRef.current?.triggerAction('interact')}
                  className="w-12 h-12 rounded-full bg-[#0d131a]/82 border border-white/20 text-xs font-bold text-white"
                >
                  F
                </button>
                <button
                  onTouchStart={() => engineRef.current?.setMobileInput({ firing: true })}
                  onTouchEnd={() => engineRef.current?.setMobileInput({ firing: false })}
                  className="w-16 h-16 rounded-full bg-[#f5b041] text-[#11151b] text-xs font-bold"
                >
                  FIRE
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
