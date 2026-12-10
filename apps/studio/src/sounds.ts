/*
 * The sounds the picture makes when it is touched. All of them are made on the
 * spot from sine waves and noise: nothing is downloaded, and nothing sounds
 * until someone has touched the page, which is also when browsers allow it.
 */

/** What was touched. */
export type Sound = 'light' | 'star' | 'foliage' | 'thing' | 'sky' | 'snow' | 'open' | 'hop' | 'nod' | 'window' | 'finale';

/** C major pentatonic from C5 up: any of these sound well together, in any order. */
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98];

let context: AudioContext | undefined;
let out: GainNode | undefined;
let hiss: AudioBuffer | undefined;

function ready(): { ctx: AudioContext; out: GainNode } | undefined {
  try {
    if (!context) {
      context = new AudioContext();
      out = context.createGain();
      out.gain.value = 0.22;
      out.connect(context.destination);
    }
    if (context.state === 'suspended') void context.resume();
    return out ? { ctx: context, out } : undefined;
  } catch {
    return undefined; // No sound here: the picture is no worse for it.
  }
}

/** A small bell: a tone, and a fainter, shorter one well above it. */
function bell(ctx: AudioContext, out: GainNode, pitch: number, at: number, loud = 1, ring = 1.3): void {
  for (const [times, share, lasts] of [
    [1, 1, ring],
    [2.76, 0.32, ring * 0.45],
    [5.4, 0.12, ring * 0.2],
  ] as const) {
    const tone = ctx.createOscillator();
    const level = ctx.createGain();
    tone.frequency.value = pitch * times;
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(loud * share, at + 0.006);
    level.gain.exponentialRampToValueAtTime(0.0001, at + lasts);
    tone.connect(level).connect(out);
    tone.start(at);
    tone.stop(at + lasts + 0.05);
  }
}

/** A breath of noise through a filter: needles brushed, or snow kicked up. */
function rustle(ctx: AudioContext, out: GainNode, at: number, pitch: number, lasts: number, loud: number): void {
  if (!hiss) {
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const noise = ctx.createBufferSource();
  const band = ctx.createBiquadFilter();
  const level = ctx.createGain();
  noise.buffer = hiss;
  band.type = 'bandpass';
  band.frequency.value = pitch;
  band.Q.value = 0.8;
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(loud, at + lasts * 0.25);
  level.gain.exponentialRampToValueAtTime(0.0001, at + lasts);
  noise.connect(band).connect(level).connect(out);
  noise.start(at, Math.random() * 0.5);
  noise.stop(at + lasts + 0.05);
}

/**
 * Sound for a touch. `height` is how far up the sheet it was, 0 at the foot
 * and 1 at the top: lamps higher on the tree ring higher.
 */
export function play(sound: Sound, height = 0.5): void {
  const audio = ready();
  if (!audio) return;
  const { ctx, out: to } = audio;
  const now = ctx.currentTime + 0.01;
  const step = Math.max(0, Math.min(SCALE.length - 1, Math.round(height * (SCALE.length - 1))));
  const note = (i: number): number => SCALE[Math.max(0, Math.min(SCALE.length - 1, i))] ?? 880;
  switch (sound) {
    case 'light':
      bell(ctx, to, note(step), now);
      break;
    case 'thing':
      bell(ctx, to, note(step), now, 0.8, 0.9);
      bell(ctx, to, note(step + 2), now + 0.09, 0.8, 1.1);
      break;
    case 'star':
      [4, 5, 6, 7, 8].forEach((i, k) => bell(ctx, to, note(i), now + k * 0.085, 0.75, 1.8));
      break;
    case 'open':
      [0, 2, 4, 5].forEach((i, k) => bell(ctx, to, note(i), now + k * 0.14, 0.7, 1.6));
      break;
    case 'foliage':
      rustle(ctx, to, now, 3200, 0.32, 0.5);
      rustle(ctx, to, now + 0.11, 4300, 0.26, 0.3);
      break;
    case 'snow':
      rustle(ctx, to, now, 900, 0.3, 0.7);
      break;
    case 'hop':
      // A hat that jumps three times, each less than the last: three soft thumps going down.
      [0, 0.29, 0.57].forEach((wait, k) => rustle(ctx, to, now + wait, 620 - k * 110, 0.14, 0.7 - k * 0.2));
      bell(ctx, to, note(6), now, 0.3, 0.5);
      break;
    case 'nod':
      // A little harness bell, twice, as the ears shake.
      bell(ctx, to, note(7), now + 0.42, 0.4, 0.5);
      bell(ctx, to, note(8), now + 0.52, 0.35, 0.5);
      rustle(ctx, to, now, 1500, 0.2, 0.25);
      break;
    case 'window':
      // Off with a click, on again with a warm note.
      rustle(ctx, to, now, 2400, 0.05, 0.5);
      bell(ctx, to, note(2), now + 0.5, 0.6, 1.4);
      break;
    case 'finale':
      // Up the scale and a chord held at the top.
      [0, 2, 4, 5, 7, 8].forEach((i, k) => bell(ctx, to, note(i), now + k * 0.12, 0.6, 1.6));
      [4, 6, 8].forEach((i) => bell(ctx, to, note(i), now + 0.95, 0.5, 2.8));
      break;
    case 'sky': {
      // A falling glide with a little sparkle at the start.
      const tone = ctx.createOscillator();
      const level = ctx.createGain();
      tone.frequency.setValueAtTime(2300, now);
      tone.frequency.exponentialRampToValueAtTime(820, now + 0.7);
      level.gain.setValueAtTime(0, now);
      level.gain.linearRampToValueAtTime(0.28, now + 0.03);
      level.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
      tone.connect(level).connect(to);
      tone.start(now);
      tone.stop(now + 0.8);
      bell(ctx, to, note(8), now, 0.35, 0.7);
      break;
    }
  }
}

/**
 * A small bell for each lamp as it lights, `wait` ms from now. `height` is how
 * far up the sheet the lamp is: the lamps at the top ring highest, so lighting
 * the tree from the top down runs down the scale.
 */
export function ring(lamps: readonly { wait: number; height: number }[]): void {
  const audio = ready();
  if (!audio) return;
  const { ctx, out: to } = audio;
  const now = ctx.currentTime + 0.01;
  // Many lamps at once must not be louder than one.
  const loud = Math.min(0.55, 2.2 / Math.max(1, Math.sqrt(lamps.length)));
  for (const lamp of lamps) {
    const step = Math.max(0, Math.min(SCALE.length - 1, Math.round(lamp.height * (SCALE.length - 1))));
    bell(ctx, to, SCALE[step] ?? 880, now + lamp.wait / 1000, loud, 1.1);
  }
}
