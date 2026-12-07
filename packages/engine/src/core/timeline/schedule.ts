import type { StrokeRole } from '../document/types';
import type { PigmentRibbon } from '../plugin/types';
import type { Rng } from '../random/rng';

/** A ribbon plus the moment (ms from the start of the drawing) the pen touches down. */
export interface ScheduledRibbon {
  ribbon: PigmentRibbon;
  start: number;
}

/** Everything one stroke turned into. Its ribbons are laid down together. */
export interface StrokeGroup {
  role: StrokeRole;
  ribbons: PigmentRibbon[];
}

export interface Timeline {
  ribbons: ScheduledRibbon[];
  /** Total length of the drawing animation in ms. */
  duration: number;
  /** When each group begins, in the order the groups were given. */
  starts: number[];
}

/**
 * Lay strokes out one after another in time, with the small pauses a person
 * makes: a beat to reposition after each line, barely any between scribbles,
 * and a longer one when switching from outlining to colouring.
 */
export function schedule(groups: readonly StrokeGroup[], rng: Rng): Timeline {
  const ribbons: ScheduledRibbon[] = [];
  const starts: number[] = [];
  let cursor = 250;
  let previous: StrokeRole | undefined;

  for (const group of groups) {
    if (group.ribbons.length === 0) {
      starts.push(cursor);
      continue;
    }
    if (previous !== undefined && previous !== group.role) cursor += 380;
    starts.push(cursor);

    let length = 0;
    for (const ribbon of group.ribbons) {
      ribbons.push({ ribbon, start: cursor });
      const last = ribbon.points[ribbon.points.length - 1];
      if (last && last.t > length) length = last.t;
    }
    // The pause never outlasts the mark itself: a dab or a dot is followed by
    // a flick of the wrist, not by the beat a long line earns.
    const rest = group.role === 'line' ? rng.range(130, 260) : rng.range(35, 90);
    cursor += length + Math.min(rest, length * 0.5);
    previous = group.role;
  }

  return { ribbons, duration: cursor, starts };
}
