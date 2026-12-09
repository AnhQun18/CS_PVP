import type { SimEvent } from '@cs-pvp/sim';
import { worldToCss, type CameraViewport } from './camera';

type BasicAttackEvent = Extract<SimEvent, { type: 'BASIC_ATTACK_FIRED' }>;

interface TracerFx {
  kind: 'sniper' | 'railgun';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  age: number;
  duration: number;
  isCrit: boolean;
}

interface BurstFx {
  kind: 'muzzle' | 'impact' | 'rail_impact';
  x: number;
  y: number;
  angle: number;
  age: number;
  duration: number;
  color: string;
  scale: number;
}

interface SparkFx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  duration: number;
  color: string;
  size: number;
}

interface OrbitalBeamFx {
  x: number;
  laneY: number;
  age: number;
  duration: number;
}

interface FloatingDamageFx {
  x: number;
  y: number;
  text: string;
  isCrit: boolean;
  heavy: boolean;
  age: number;
  duration: number;
}

export class CombatVfx {
  private readonly tracers: TracerFx[] = [];
  private readonly bursts: BurstFx[] = [];
  private readonly sparks: SparkFx[] = [];
  private readonly orbitalBeams: OrbitalBeamFx[] = [];
  private readonly damageNumbers: FloatingDamageFx[] = [];

  public clear(): void {
    this.tracers.length = 0;
    this.bursts.length = 0;
    this.sparks.length = 0;
    this.orbitalBeams.length = 0;
    this.damageNumbers.length = 0;
  }

  public spawnBasicAttackVfx(ev: BasicAttackEvent, muzzleX: number, muzzleY: number): void {
    const isAwakened = ev.attackerModelId === 'karin_wong_awakened';
    const dx = ev.targetX - muzzleX;
    const dy = ev.targetY - muzzleY;
    const angle = Math.atan2(dy, dx);

    this.tracers.push({
      kind: isAwakened ? 'railgun' : 'sniper',
      x1: muzzleX,
      y1: muzzleY,
      x2: ev.targetX,
      y2: ev.targetY,
      age: 0,
      duration: isAwakened ? 0.34 : 0.14,
      isCrit: ev.isCrit,
    });

    this.bursts.push({
      kind: 'muzzle',
      x: muzzleX,
      y: muzzleY,
      angle,
      age: 0,
      duration: isAwakened ? 0.22 : 0.12,
      color: isAwakened ? '#fb7185' : '#38bdf8',
      scale: isAwakened ? 1.55 : 0.9,
    });

    this.bursts.push({
      kind: isAwakened ? 'rail_impact' : 'impact',
      x: ev.targetX,
      y: ev.targetY,
      angle,
      age: 0,
      duration: isAwakened ? 0.32 : 0.18,
      color: isAwakened ? '#f97316' : '#7dd3fc',
      scale: isAwakened ? 1.65 : 0.95,
    });

    const sparkCount = isAwakened ? 12 : 6;
    for (let i = 0; i < sparkCount; i++) {
      const spread = ((i / Math.max(1, sparkCount - 1)) - 0.5) * 2.1;
      const sparkAngle = angle + Math.PI + spread;
      const speed = (isAwakened ? 280 : 190) + ((i * 53) % 140);
      this.sparks.push({
        x: ev.targetX,
        y: ev.targetY,
        vx: Math.cos(sparkAngle) * speed,
        vy: Math.sin(sparkAngle) * speed + 45,
        age: 0,
        duration: isAwakened ? 0.34 : 0.22,
        color:
          i % 3 === 0
            ? '#ffffff'
            : isAwakened
              ? '#fb923c'
              : '#7dd3fc',
        size: isAwakened ? 3.2 : 2.1,
      });
    }

    const jitterX = ((ev.shotIndex + ev.attackerUid) % 3 - 1) * 22;
    const jitterY = ev.shotIndex * 18;
    const formatted = ev.damage.toLocaleString('en-US');
    this.damageNumbers.push({
      x: ev.targetX + jitterX,
      y: ev.targetY + 34 + jitterY,
      text: ev.isCrit ? `CRIT -${formatted}` : `-${formatted}`,
      isCrit: ev.isCrit,
      heavy: isAwakened,
      age: 0,
      duration: 0.78,
    });
  }

  public spawnOrbitalDropVfx(x: number, laneY: number): void {
    this.orbitalBeams.push({
      x,
      laneY,
      age: 0,
      duration: 0.55,
    });
  }

  public update(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i]!.age += dt;
      if (this.tracers[i]!.age >= this.tracers[i]!.duration) {
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      this.bursts[i]!.age += dt;
      if (this.bursts[i]!.age >= this.bursts[i]!.duration) {
        this.bursts.splice(i, 1);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]!;
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy -= 420 * dt;
      if (s.age >= s.duration) {
        this.sparks.splice(i, 1);
      }
    }

    for (let i = this.orbitalBeams.length - 1; i >= 0; i--) {
      this.orbitalBeams[i]!.age += dt;
      if (this.orbitalBeams[i]!.age >= this.orbitalBeams[i]!.duration) {
        this.orbitalBeams.splice(i, 1);
      }
    }

    for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
      const d = this.damageNumbers[i]!;
      d.age += dt;
      d.y += 58 * dt;
      if (d.age >= d.duration) {
        this.damageNumbers.splice(i, 1);
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D, cam: CameraViewport): void {
    this.renderOrbitalBeams(ctx, cam);
    this.renderTracers(ctx, cam);
    this.renderBursts(ctx, cam);
    this.renderSparks(ctx, cam);
    this.renderDamageNumbers(ctx, cam);
  }

  private renderOrbitalBeams(ctx: CanvasRenderingContext2D, cam: CameraViewport): void {
    for (const beam of this.orbitalBeams) {
      const t = Math.min(1, beam.age / beam.duration);
      const alpha = 1 - t;
      const basePt = worldToCss(cam, beam.x, beam.laneY);
      const width = (48 * (1 - t * 0.55) + 12) * cam.scale;

      ctx.save();
      const grad = ctx.createLinearGradient(basePt.x - width, 0, basePt.x + width, 0);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.25, `rgba(56, 189, 248, ${(alpha * 0.45).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(255, 255, 255, ${(alpha * 0.92).toFixed(3)})`);
      grad.addColorStop(0.75, `rgba(244, 63, 94, ${(alpha * 0.5).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(basePt.x - width, 0, width * 2, basePt.y);

      ctx.strokeStyle = `rgba(224, 242, 254, ${(alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(
        basePt.x,
        basePt.y,
        (26 + t * 88) * cam.scale,
        (9 + t * 28) * cam.scale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderTracers(ctx: CanvasRenderingContext2D, cam: CameraViewport): void {
    for (const fx of this.tracers) {
      const t = Math.min(1, fx.age / fx.duration);
      const p1 = worldToCss(cam, fx.x1, fx.y1);
      const p2 = worldToCss(cam, fx.x2, fx.y2);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const angle = Math.atan2(dy, dx);

      ctx.save();
      if (fx.kind === 'sniper') {
        const headT = Math.min(1, t * 1.45);
        const tailT = Math.max(0, headT - 0.55);
        const sx = p1.x + dx * tailT;
        const sy = p1.y + dy * tailT;
        const ex = p1.x + dx * headT;
        const ey = p1.y + dy * headT;
        const alpha = 1 - Math.pow(t, 2);

        // Luminous outer trail
        ctx.strokeStyle = fx.isCrit
          ? `rgba(250, 204, 21, ${(alpha * 0.72).toFixed(3)})`
          : `rgba(56, 189, 248, ${(alpha * 0.75).toFixed(3)})`;
        ctx.lineWidth = Math.max(2.5, 5.5 * cam.scale);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Blazing white core
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, 2.2 * cam.scale);
        ctx.beginPath();
        ctx.moveTo(sx + (ex - sx) * 0.35, sy + (ey - sy) * 0.35);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      } else {
        // Awakened Karin piercing railgun beam
        const fade = 1 - Math.pow(t, 1.8);
        const extendT = Math.min(1, t * 6.5);
        const ex = p1.x + dx * extendT;
        const ey = p1.y + dy * extendT;
        const beamW = (18 * (1 - t * 0.5) + 4) * cam.scale;

        // Outer crimson-amber plasma envelope
        ctx.strokeStyle = `rgba(249, 115, 22, ${(fade * 0.55).toFixed(3)})`;
        ctx.lineWidth = beamW;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Mid rose-crimson core
        ctx.strokeStyle = `rgba(244, 63, 94, ${(fade * 0.85).toFixed(3)})`;
        ctx.lineWidth = beamW * 0.55;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Incandescent white laser line
        ctx.strokeStyle = `rgba(255, 255, 255, ${fade.toFixed(3)})`;
        ctx.lineWidth = Math.max(2, beamW * 0.24);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Railgun shock rings spaced near muzzle
        for (let r = 0; r < 3; r++) {
          const ringProgress = Math.max(0, Math.min(1, t * 1.4 - r * 0.12));
          if (ringProgress <= 0) continue;
          const distAlong = (36 + r * 52 + ringProgress * 28) * cam.scale;
          const rx = p1.x + Math.cos(angle) * distAlong;
          const ry = p1.y + Math.sin(angle) * distAlong;
          ctx.save();
          ctx.translate(rx, ry);
          ctx.rotate(angle);
          ctx.strokeStyle = `rgba(224, 242, 254, ${((1 - ringProgress) * 0.82).toFixed(3)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(0, 0, 5 * cam.scale, (15 + ringProgress * 18) * cam.scale, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }

  private renderBursts(ctx: CanvasRenderingContext2D, cam: CameraViewport): void {
    for (const b of this.bursts) {
      const t = Math.min(1, b.age / b.duration);
      const alpha = 1 - t;
      const pt = worldToCss(cam, b.x, b.y);
      const radius = (b.kind === 'muzzle' ? 22 : 34) * b.scale * (0.45 + t * 0.85) * cam.scale;

      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.globalAlpha = alpha;

      // Glow circle
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.42, b.color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();

      // Cross flash star
      ctx.rotate(b.angle);
      ctx.fillStyle = '#ffffff';
      const spikeL = radius * 1.45;
      const spikeW = Math.max(1.5, 4 * b.scale * cam.scale * (1 - t));
      ctx.beginPath();
      ctx.moveTo(-spikeL * 0.5, 0);
      ctx.lineTo(0, -spikeW);
      ctx.lineTo(spikeL, 0);
      ctx.lineTo(0, spikeW);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, -spikeL * 0.7);
      ctx.lineTo(spikeW, 0);
      ctx.lineTo(0, spikeL * 0.7);
      ctx.lineTo(-spikeW, 0);
      ctx.closePath();
      ctx.fill();

      // Extra expanding shockwave ring for Awakened railgun impact
      if (b.kind === 'rail_impact') {
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = Math.max(1.5, 3 * (1 - t));
        ctx.beginPath();
        ctx.arc(0, 0, radius * 1.15, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private renderSparks(ctx: CanvasRenderingContext2D, cam: CameraViewport): void {
    for (const s of this.sparks) {
      const t = Math.min(1, s.age / s.duration);
      const alpha = 1 - t;
      const pt = worldToCss(cam, s.x, s.y);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(1, s.size * cam.scale * (1 - t * 0.5)), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderDamageNumbers(ctx: CanvasRenderingContext2D, cam: CameraViewport): void {
    for (const d of this.damageNumbers) {
      const t = Math.min(1, d.age / d.duration);
      const alpha = t < 0.68 ? 1 : 1 - (t - 0.68) / 0.32;
      const popScale = t < 0.14 ? 1.28 - t * 2.0 : 1.0;
      const pt = worldToCss(cam, d.x, d.y);
      const fontSize = Math.round((d.isCrit ? (d.heavy ? 18 : 15.5) : (d.heavy ? 15.5 : 13.5)) * popScale);

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `700 ${fontSize}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(7, 11, 18, 0.92)';
      ctx.strokeText(d.text, pt.x, pt.y);
      ctx.fillStyle = d.isCrit ? '#fde047' : d.heavy ? '#fda4af' : '#e0f2fe';
      ctx.fillText(d.text, pt.x, pt.y);
      ctx.restore();
    }
  }
}
