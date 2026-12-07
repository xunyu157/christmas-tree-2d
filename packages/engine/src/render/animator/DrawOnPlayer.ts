import type { ScheduledRibbon } from '../../core/timeline/schedule';
import type { RibbonSink } from '../painter/ribbonBatch';

/**
 * Plays a drawing back in time. Each call to `advance` hands the sink only the
 * pieces of stroke that appeared since the previous call, so the renderer can
 * append them to what is already on the page instead of redrawing it.
 */
export class DrawOnPlayer {
  /** For each ribbon, the index of the last point already drawn. */
  private readonly drawn: Int32Array;
  /** Ribbons before this index are complete. */
  private cursor = 0;

  constructor(
    private readonly ribbons: readonly ScheduledRibbon[],
    readonly duration: number,
  ) {
    this.drawn = new Int32Array(ribbons.length);
  }

  get finished(): boolean {
    return this.cursor >= this.ribbons.length;
  }

  reset(): void {
    this.drawn.fill(0);
    this.cursor = 0;
  }

  /** Draw everything due by `time` (ms). Pass `Infinity` to finish at once. */
  advance(time: number, sink: RibbonSink): void {
    for (let i = this.cursor; i < this.ribbons.length; i++) {
      const { ribbon, start } = this.ribbons[i]!;
      if (start > time) break; // sorted by start: nothing later is due either

      const points = ribbon.points;
      const last = points.length - 1;
      const from = this.drawn[i]!;
      if (from >= last) continue;

      const local = time - start;
      let to = from;
      while (to < last && points[to + 1]!.t <= local) to++;
      if (to > from) {
        sink.add(ribbon, from, to);
        this.drawn[i] = to;
      }
    }
    while (
      this.cursor < this.ribbons.length &&
      this.drawn[this.cursor]! >= this.ribbons[this.cursor]!.ribbon.points.length - 1
    ) {
      this.cursor++;
    }
  }
}
