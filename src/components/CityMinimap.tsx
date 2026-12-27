import { useEffect, useRef } from 'react';
import type { CityHudSnapshot } from '../city/types';

export function CityMinimap({ hud }: { hud: CityHudSnapshot }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const w = 188;
    const h = 128;
    const scale = 0.72; // px per meter around player
    const cx = w / 2;
    const cy = h / 2;

    const toPx = (wx: number, wz: number): [number, number] => [
      cx + (wx - hud.playerX) * scale,
      cy + (wz - hud.playerZ) * scale,
    ];

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1d2228';
    ctx.fillRect(0, 0, w, h);

    // Sandy beach & Pacific ocean on south side
    const [, beachY] = toPx(0, 112);
    const [, waterY] = toPx(0, 166);
    if (beachY < h) {
      ctx.fillStyle = '#b49e74';
      ctx.fillRect(0, Math.max(0, beachY), w, h - Math.max(0, beachY));
    }
    if (waterY < h) {
      ctx.fillStyle = '#184b63';
      ctx.fillRect(0, Math.max(0, waterY), w, h - Math.max(0, waterY));
    }

    // Asphalt road grid lines
    ctx.strokeStyle = '#3a414a';
    ctx.lineWidth = 7;
    for (const rx of [-120, -60, 0, 60, 120]) {
      const [px] = toPx(rx, 0);
      if (px > -10 && px < w + 10) {
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, Math.min(h, Math.max(0, beachY)));
        ctx.stroke();
      }
    }
    for (const rz of [-120, -60, 0, 60, 102]) {
      const [, py] = toPx(0, rz);
      if (py > -10 && py < h + 10) {
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(w, py);
        ctx.stroke();
      }
    }

    // Downtown Park Plaza
    const [parkX, parkY] = toPx(30, 30);
    ctx.fillStyle = '#3f5a33';
    ctx.fillRect(parkX - 13, parkY - 13, 26, 26);

    // Entities (cars, friends, enemies, crates, mission waypoint)
    for (const e of hud.minimapEntities) {
      if (e.kind === 'player') continue;
      const [ex, ey] = toPx(e.x, e.z);
      const clampedX = Math.max(6, Math.min(w - 6, ex));
      const clampedY = Math.max(6, Math.min(h - 6, ey));

      if (e.kind === 'waypoint' || e.kind === 'crate') {
        ctx.fillStyle = '#f5b041';
        ctx.beginPath();
        ctx.arc(clampedX, clampedY, e.kind === 'waypoint' ? 5.5 : 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0c1015';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (e.kind === 'enemy') {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(clampedX, clampedY, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'police') {
        ctx.fillStyle = '#3b82f6';
        ctx.fillRect(ex - 3, ey - 3, 6, 6);
      } else if (e.kind === 'friend') {
        ctx.fillStyle = e.color ?? '#38bdf8';
        ctx.beginPath();
        ctx.arc(clampedX, clampedY, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (e.kind === 'car') {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(ex - 2, ey - 2, 4, 4);
      }
    }

    // Center Player Arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-hud.playerYaw + Math.PI);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0b1016';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud]);

  return (
    <div className="w-[188px] overflow-hidden rounded border border-white/18 bg-[#0c1117]/90 shadow-lg">
      <div className="relative">
        <canvas ref={ref} width={188} height={128} className="block w-[188px] h-[128px]" />
        <div className="absolute top-1.5 left-2 text-[10px] font-semibold text-white/90 bg-black/50 px-1.5 py-0.5 rounded">
          {hud.streetName}
        </div>
      </div>
      {/* Classic GTA-style integrated HP & Armor bar strip beneath radar */}
      <div className="grid grid-cols-2 gap-1 p-1 bg-[#0a0e13]">
        <div className="h-2 bg-white/10 overflow-hidden rounded-[2px]">
          <div
            className={`h-full transition-all duration-100 ${hud.hp < 35 ? 'bg-rose-500' : 'bg-[#4ade80]'}`}
            style={{ width: `${(hud.hp / hud.maxHp) * 100}%` }}
          />
        </div>
        <div className="h-2 bg-white/10 overflow-hidden rounded-[2px]">
          <div
            className="h-full bg-[#38bdf8] transition-all duration-100"
            style={{ width: `${(hud.armor / hud.maxArmor) * 100}%` }}
          />
        </div>
      </div>
    </div>
  );
}
