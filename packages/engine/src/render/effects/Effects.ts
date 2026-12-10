import { mixColor, type Rgb } from '../../core/color/color';
import type { Vec2 } from '../../core/math/vec';
import type { PigmentRibbon } from '../../core/plugin/types';
import { createRng } from '../../core/random/rng';

/** A mote of light thrown off by something that was touched. Distances in document units, times in ms. */
interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: Rgb;
  /** Downward pull, units per ms². */
  gravity: number;
  /** Share of its speed lost per ms. */
  drag: number;
  /** How many ms of travel its tail covers. */
  trail: number;
}

/** A pool of light that swells and fades. */
interface Pulse {
  x: number;
  y: number;
  from: number;
  to: number;
  age: number;
  life: number;
  color: Rgb;
  strength: number;
}

/** A patch of the picture moved about: wagged from side to side, hopped up and down, or nodded. */
interface Shake {
  x: number;
  y: number;
  radius: number;
  age: number;
  life: number;
  amount: number;
  mode: 'wag' | 'hop' | 'nod';
}

/** A lamp kept alight for as long as it is held. */
interface Lit {
  x: number;
  y: number;
  radius: number;
  color: Rgb;
  /** Below zero while it waits its turn. */
  age: number;
  /** How long since it was let go, in ms; undefined while it is held. */
  fading: number | undefined;
}

/** A patch gone dark for a moment. */
interface Shade {
  x: number;
  y: number;
  radius: number;
  age: number;
  life: number;
}

/** A lamp to kindle: where it is, how big, what colour. */
export interface Lamp {
  center: Vec2;
  radius: number;
  color: Rgb;
}

/** How long a kindled lamp takes to die down once let go, in ms. */
const DIE_DOWN = 1500;
/** Lamps held alight are let go by themselves after this long, in case the finger never lifts. */
const HELD_AT_MOST = 20_000;

const WHITE: Rgb = [1, 1, 1];

/**
 * What the picture does when it is touched: short-lived light and movement
 * laid over the finished painting, never part of it. Nothing here touches the
 * GPU: each frame it hands the renderer a list of ribbons of light to draw,
 * and says how the painting beneath should be shaken.
 */
export class Effects {
  private sparks: Spark[] = [];
  private pulses: Pulse[] = [];
  private shake: Shake | undefined;
  private shadow: Shade | undefined;
  private lit: Lit[] = [];
  /** Things set to happen a little later, by this clock (ms). */
  private later: { at: number; run: () => void }[] = [];
  private clock = 0;
  /** Its own stream of randomness: reactions are play, not part of the reproducible picture. */
  private readonly rng = createRng(0x51a7);

  /** True while anything is still moving or glowing. */
  get active(): boolean {
    return (
      this.sparks.length > 0 ||
      this.pulses.length > 0 ||
      this.shake !== undefined ||
      this.shadow !== undefined ||
      this.lit.length > 0 ||
      this.later.length > 0
    );
  }

  /** A lamp touched: it flares, and a few sparks drop from it. */
  light(center: Vec2, radius: number, color: Rgb): void {
    const tint = mixColor(color, WHITE, 0.5);
    this.pulses.push({ x: center.x, y: center.y, from: radius * 2.2, to: radius * 8, age: 0, life: 760, color: tint, strength: 1 });
    this.pulses.push({ x: center.x, y: center.y, from: radius * 1.4, to: radius * 3.4, age: 0, life: 460, color: WHITE, strength: 1 });
    for (let i = 0; i < 20; i++) {
      const angle = this.rng.range(0, Math.PI * 2);
      const speed = this.rng.range(0.1, 0.38);
      this.sparks.push({
        x: center.x + Math.cos(angle) * radius * 0.6,
        y: center.y + Math.sin(angle) * radius * 0.6,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.05,
        age: 0,
        life: this.rng.range(650, 1250),
        size: this.rng.range(2.6, 5.6),
        color: this.rng.chance(0.5) ? WHITE : tint,
        gravity: 0.00042,
        drag: 0.0016,
        trail: 46,
      });
    }
  }

  /** The star touched: a ring of sparks flung outwards, longest from its points. */
  star(center: Vec2, radius: number, color: Rgb): void {
    const tint = mixColor(color, WHITE, 0.35);
    this.pulses.push({ x: center.x, y: center.y, from: radius * 1.2, to: radius * 5, age: 0, life: 900, color: tint, strength: 1 });
    this.pulses.push({ x: center.x, y: center.y, from: radius * 0.9, to: radius * 2.2, age: 0, life: 520, color: WHITE, strength: 1 });
    for (let i = 0; i < 46; i++) {
      const onPoint = i < 10;
      const angle = onPoint
        ? -Math.PI / 2 + (i * Math.PI * 2) / 5 + this.rng.normal(0, 0.05)
        : this.rng.range(0, Math.PI * 2);
      const speed = onPoint ? this.rng.range(0.5, 0.78) : this.rng.range(0.16, 0.56);
      this.sparks.push({
        x: center.x + Math.cos(angle) * radius * 0.5,
        y: center.y + Math.sin(angle) * radius * 0.5,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: this.rng.range(900, 1700),
        size: onPoint ? this.rng.range(4.6, 7) : this.rng.range(2.6, 5.4),
        color: this.rng.chance(0.4) ? WHITE : tint,
        gravity: 0.00016,
        drag: 0.0022,
        trail: onPoint ? 90 : 52,
      });
    }
  }

  /** A bough touched: it shakes, and the snow on it comes down. */
  foliage(center: Vec2, ring: readonly Vec2[], at: Vec2): void {
    let minX = Infinity;
    let maxX = -Infinity;
    for (const p of ring) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
    }
    const half = Math.max(1, (maxX - minX) / 2);
    this.shake = { x: center.x, y: center.y, radius: half * 1.05, age: 0, life: 900, amount: Math.min(18, 7 + half * 0.034), mode: 'wag' };

    // Snow slides off the underside of the bough, most of it near the finger.
    const low = ring.filter((p) => p.y > center.y);
    const from = low.length > 0 ? low : ring;
    for (let i = 0; i < 70; i++) {
      const near = this.rng.chance(0.6);
      let p = from[this.rng.int(0, from.length - 1)]!;
      if (near) {
        // The closest of a few tries.
        for (let k = 0; k < 4; k++) {
          const q = from[this.rng.int(0, from.length - 1)]!;
          if (Math.abs(q.x - at.x) < Math.abs(p.x - at.x)) p = q;
        }
      }
      this.sparks.push({
        x: p.x + this.rng.normal(0, 9),
        y: p.y - this.rng.range(0, 14),
        vx: this.rng.normal(0, 0.03),
        vy: this.rng.range(0, 0.05),
        age: -this.rng.range(0, 260), // not all at once
        life: this.rng.range(1100, 2100),
        size: this.rng.range(2.4, 6.2),
        color: WHITE,
        gravity: 0.00034,
        drag: 0.0012,
        trail: 30,
      });
    }
  }

  /** Anything else touched: a brief shimmer. */
  shimmer(center: Vec2, radius: number, color: Rgb): void {
    const tint = mixColor(color, WHITE, 0.5);
    this.pulses.push({ x: center.x, y: center.y, from: radius * 0.9, to: radius * 2.4, age: 0, life: 560, color: tint, strength: 0.8 });
    for (let i = 0; i < 9; i++) {
      const angle = this.rng.range(0, Math.PI * 2);
      const speed = this.rng.range(0.05, 0.16);
      this.sparks.push({
        x: center.x + Math.cos(angle) * radius * 0.7,
        y: center.y + Math.sin(angle) * radius * 0.7,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.04,
        age: 0,
        life: this.rng.range(450, 800),
        size: this.rng.range(2.4, 4.6),
        color: WHITE,
        gravity: 0.0003,
        drag: 0.002,
        trail: 26,
      });
    }
  }

  /** A hat knocked: it jumps, lands, jumps a little less, and the snow on it comes off. */
  hop(center: Vec2, radius: number): void {
    this.shake = { x: center.x, y: center.y, radius, age: 0, life: 1000, amount: Math.min(30, radius * 0.6), mode: 'hop' };
    for (let i = 0; i < 18; i++) {
      this.sparks.push({
        x: center.x + this.rng.normal(0, radius * 0.45),
        y: center.y - radius * 0.2 + this.rng.normal(0, radius * 0.2),
        vx: this.rng.normal(0, 0.06),
        vy: -this.rng.range(0.05, 0.2),
        age: -this.rng.range(60, 220), // shaken loose as it leaves the head
        life: this.rng.range(700, 1300),
        size: this.rng.range(2.2, 4.6),
        color: WHITE,
        gravity: 0.0005,
        drag: 0.0016,
        trail: 18,
      });
    }
  }

  /** A creature touched: its head comes up, then it shakes its ears. */
  nod(center: Vec2, radius: number): void {
    this.shake = { x: center.x, y: center.y, radius, age: 0, life: 1150, amount: Math.min(16, radius * 0.32), mode: 'nod' };
  }

  /** A lit window touched: the light goes out, and comes on again with a flare. */
  blink(center: Vec2, radius: number, color: Rgb): void {
    this.shadow = { x: center.x, y: center.y, radius: radius * 4.2, age: 0, life: 620 };
    this.later.push({ at: this.clock + 500, run: () => this.light(center, radius, color) });
  }

  /**
   * Light the lamps one after another, in the order given, and keep them
   * alight until `release`. Returns how long after now each one catches, in ms.
   */
  kindle(lamps: readonly Lamp[]): number[] {
    const gap = Math.min(95, 1700 / Math.max(1, lamps.length));
    return lamps.map((lamp, i) => {
      const wait = i * gap;
      this.lit.push({ x: lamp.center.x, y: lamp.center.y, radius: lamp.radius, color: lamp.color, age: -wait, fading: undefined });
      return wait;
    });
  }

  /** Let the kindled lamps die down. */
  release(): void {
    for (const lamp of this.lit) lamp.fading ??= 0;
  }

  /** Shooting stars, one after another, across the top of the sheet. */
  shower(sheetWidth: number, sheetHeight: number, count = 7): void {
    let at = this.clock;
    for (let i = 0; i < count; i++) {
      const from = { x: sheetWidth * this.rng.range(0.08, 0.92), y: sheetHeight * this.rng.range(0.04, 0.3) };
      this.later.push({ at, run: () => this.shootingStar(from, sheetHeight) });
      at += this.rng.range(240, 460);
    }
  }

  /** Do `run` after `wait` ms of the effects' own clock. */
  after(wait: number, run: () => void): void {
    this.later.push({ at: this.clock + wait, run });
  }

  /** The empty sky touched: a shooting star sets off from there, leaving a little dust behind it. */
  shootingStar(at: Vec2, sheetHeight: number): void {
    const way = this.rng.chance(0.5) ? 1 : -1;
    const slope = this.rng.range(0.3, 0.6);
    const speed = sheetHeight * this.rng.range(0.001, 0.0013);
    const vx = way * Math.cos(slope) * speed;
    const vy = Math.sin(slope) * speed;
    this.pulses.push({ x: at.x, y: at.y, from: 8, to: sheetHeight * 0.07, age: 0, life: 520, color: WHITE, strength: 0.9 });
    // The head, and a wider, softer one riding with it so that it reads from across the room.
    this.sparks.push({ x: at.x, y: at.y, vx, vy, age: 0, life: 1100, size: sheetHeight * 0.011, color: WHITE, gravity: 0, drag: 0.0011, trail: 330 });
    this.sparks.push({ x: at.x, y: at.y, vx, vy, age: 0, life: 1100, size: sheetHeight * 0.02, color: [1, 0.95, 0.8], gravity: 0, drag: 0.0011, trail: 200 });
    for (let i = 0; i < 28; i++) {
      // Shed along the way: each sets off a little later down the path, and soon falls behind.
      const along = this.rng.range(0.05, 0.75);
      this.sparks.push({
        x: at.x + vx * along * 420,
        y: at.y + vy * along * 420,
        vx: vx * this.rng.range(0.05, 0.22) + this.rng.normal(0, 0.02),
        vy: vy * this.rng.range(0.05, 0.22) + this.rng.normal(0, 0.02),
        age: -along * 420,
        life: this.rng.range(700, 1500),
        size: this.rng.range(3, 6.5),
        color: this.rng.chance(0.5) ? WHITE : [1, 0.93, 0.74],
        gravity: 0.00006,
        drag: 0.003,
        trail: 22,
      });
    }
  }

  /** The snow on the ground touched: a puff is kicked up and settles again. */
  puff(at: Vec2): void {
    this.pulses.push({ x: at.x, y: at.y, from: 8, to: 42, age: 0, life: 380, color: [0.96, 0.97, 1], strength: 0.3 });
    for (let i = 0; i < 40; i++) {
      const angle = -Math.PI * this.rng.range(0.12, 0.88);
      const speed = this.rng.range(0.16, 0.62);
      this.sparks.push({
        x: at.x + this.rng.normal(0, 14),
        y: at.y + this.rng.normal(0, 4),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: this.rng.range(650, 1300),
        size: this.rng.range(2.4, 5.6),
        color: [0.96, 0.97, 1],
        gravity: 0.00062,
        drag: 0.0024,
        trail: 16,
      });
    }
  }

  /** Move everything on by `dt` ms and drop what has burnt out. */
  step(dt: number): void {
    this.clock += dt;
    if (this.later.length > 0) {
      const due = this.later.filter((item) => item.at <= this.clock);
      this.later = this.later.filter((item) => item.at > this.clock);
      for (const item of due) item.run();
    }
    for (const lamp of this.lit) {
      const before = lamp.age;
      lamp.age += dt;
      // The moment it catches, it spits a few sparks.
      if (before < 0 && lamp.age >= 0) {
        for (let i = 0; i < 5; i++) {
          const angle = this.rng.range(0, Math.PI * 2);
          const speed = this.rng.range(0.08, 0.26);
          this.sparks.push({
            x: lamp.x,
            y: lamp.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 0.04,
            age: 0,
            life: this.rng.range(500, 950),
            size: this.rng.range(2.4, 4.6),
            color: this.rng.chance(0.5) ? WHITE : mixColor(lamp.color, WHITE, 0.5),
            gravity: 0.0004,
            drag: 0.0018,
            trail: 36,
          });
        }
      }
      if (lamp.fading !== undefined) lamp.fading += dt;
      else if (lamp.age > HELD_AT_MOST) lamp.fading = 0;
    }
    this.lit = this.lit.filter((lamp) => lamp.fading === undefined || lamp.fading < DIE_DOWN);
    if (this.shadow) {
      this.shadow.age += dt;
      if (this.shadow.age >= this.shadow.life) this.shadow = undefined;
    }
    for (const s of this.sparks) {
      s.age += dt;
      if (s.age < 0) continue; // still waiting to let go
      const keep = Math.max(0, 1 - s.drag * dt);
      s.vx *= keep;
      s.vy = s.vy * keep + s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
    this.sparks = this.sparks.filter((s) => s.age < s.life);
    for (const p of this.pulses) p.age += dt;
    this.pulses = this.pulses.filter((p) => p.age < p.life);
    if (this.shake) {
      this.shake.age += dt;
      if (this.shake.age >= this.shake.life) this.shake = undefined;
    }
  }

  /** Forget everything at once, as when a new picture is shown. */
  clear(): void {
    this.sparks = [];
    this.pulses = [];
    this.shake = undefined;
    this.shadow = undefined;
    this.lit = [];
    this.later = [];
  }

  /**
   * How the painting is shoved about this instant: centre, reach, the shove
   * across and down in document units, and how tall the patch is next to how wide.
   */
  poke(): readonly [x: number, y: number, radius: number, shoveX: number, shoveY: number, squash: number] {
    const s = this.shake;
    if (!s) return [0, 0, 0, 0, 0, 0];
    const t = s.age / s.life;
    if (s.mode === 'hop') {
      // Up, down, and up again not so far: three hops and a bit before it is still.
      return [s.x, s.y, s.radius, 0, -s.amount * Math.abs(Math.sin(s.age * 0.011)) * (1 - t) ** 2, 1];
    }
    if (s.mode === 'nod') {
      // The head comes up and settles; half way through, a quick shake of the ears.
      const lift = -s.amount * Math.sin(Math.min(1, t * 2.2) * Math.PI) * (1 - t);
      const flick = t > 0.4 ? s.amount * 0.5 * Math.sin(s.age * 0.075) * (1 - t) * Math.min(1, (t - 0.4) * 6) : 0;
      return [s.x, s.y, s.radius, flick, lift, 1];
    }
    // A quick wag that dies away, dipping a little as it goes.
    const shove = s.amount * Math.sin(s.age * 0.034) * (1 - t) ** 2;
    return [s.x, s.y, s.radius, shove, -Math.abs(shove) * 0.3, 0.42];
  }

  /** The patch put in the dark this instant: centre, reach, and how dark (0–1). */
  shade(): readonly [x: number, y: number, radius: number, amount: number] {
    const s = this.shadow;
    if (!s) return [0, 0, 0, 0];
    const t = s.age / s.life;
    // Out at once, back on a little more slowly.
    const amount = 0.9 * Math.min(1, t / 0.12) * Math.min(1, (1 - t) / 0.25);
    return [s.x, s.y, s.radius, amount];
  }

  /** The light to draw this instant. */
  ribbons(): PigmentRibbon[] {
    const out: PigmentRibbon[] = [];
    for (const p of this.pulses) {
      const t = p.age / p.life;
      const radius = p.from + (p.to - p.from) * (1 - (1 - t) ** 2);
      const flow = Math.min(1, p.strength * (1 - t) ** 1.5);
      const point = { x: p.x, y: p.y, halfWidth: radius, flow };
      out.push({
        layer: 'glow',
        points: [
          { ...point, t: 0 },
          { ...point, t: 1 },
        ],
        material: { color: p.color, softness: 1, roughness: 0, streak: 0 },
        seed: 1,
      });
    }
    for (const lamp of this.lit) {
      if (lamp.age < 0) continue;
      // Up quickly, a slow breath while it is held, down slowly once it is let go.
      const up = Math.min(1, lamp.age / 260);
      const down = lamp.fading === undefined ? 1 : Math.max(0, 1 - lamp.fading / DIE_DOWN) ** 1.6;
      const level = up * down * (0.8 + 0.2 * Math.sin(lamp.age * 0.006 + lamp.x));
      const tint = mixColor(lamp.color, WHITE, 0.35);
      for (const [reach, color, flow] of [
        [8.5, tint, 0.42],
        [3.6, WHITE, 0.85],
      ] as const) {
        const point = { x: lamp.x, y: lamp.y, halfWidth: lamp.radius * reach, flow: flow * level };
        out.push({
          layer: 'glow',
          points: [
            { ...point, t: 0 },
            { ...point, t: 1 },
          ],
          material: { color, softness: 1, roughness: 0, streak: 0 },
          seed: 1,
        });
      }
    }
    for (const s of this.sparks) {
      if (s.age < 0) continue;
      const t = s.age / s.life;
      const flow = Math.min(1, 1.15 * (1 - t * t));
      // A tail cannot reach back past where the spark began.
      const tail = Math.max(8, Math.min(s.trail, s.age));
      out.push({
        layer: 'glow',
        points: [
          { x: s.x - s.vx * tail, y: s.y - s.vy * tail, halfWidth: s.size * 0.35, flow: 0, t: 0 },
          { x: s.x, y: s.y, halfWidth: s.size, flow, t: 1 },
        ],
        material: { color: s.color, softness: 0.75, roughness: 0, streak: 0 },
        seed: 1,
      });
      // Its glow: what makes it read as light and not as a white dot.
      const halo = { x: s.x, y: s.y, halfWidth: s.size * 3.2, flow: flow * 0.38 };
      out.push({
        layer: 'glow',
        points: [
          { ...halo, t: 0 },
          { ...halo, t: 1 },
        ],
        material: { color: s.color, softness: 1, roughness: 0, streak: 0 },
        seed: 1,
      });
    }
    return out;
  }
}
