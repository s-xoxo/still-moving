import { FRAMES, type FrameId, type ObserverLocation } from './frames';

export type DistanceMap = Record<FrameId, number>;

/**
 * Accumulates distance travelled in each reference frame since the page was opened.
 * Distances are integrated separately per frame; they are never summed, because there is
 * no absolute rest frame to sum them in.
 */
export class MotionTracker {
  readonly startedAt: Date;
  private lastMs: number;
  private _elapsedS = 0;
  private readonly distances: DistanceMap = { rotation: 0, orbit: 0, galaxy: 0, cmb: 0 };
  observer: ObserverLocation;

  constructor(observer: ObserverLocation, nowMs: number = Date.now()) {
    this.observer = { ...observer };
    this.startedAt = new Date(nowMs);
    this.lastMs = nowMs;
  }

  get elapsedS(): number {
    return this._elapsedS;
  }

  distanceKm(id: FrameId): number {
    return this.distances[id];
  }

  snapshot(): DistanceMap {
    return { ...this.distances };
  }

  /** Advance to `nowMs`, integrating speed over the interval with a midpoint sample. */
  tick(nowMs: number = Date.now()): number {
    const dtS = (nowMs - this.lastMs) / 1000;
    if (dtS <= 0) return 0;
    const mid = new Date(nowMs - (dtS * 1000) / 2);
    for (const f of FRAMES) {
      this.distances[f.id] += f.speedKms(mid, this.observer) * dtS;
    }
    this._elapsedS += dtS;
    this.lastMs = nowMs;
    return dtS;
  }

  reset(nowMs: number = Date.now()): void {
    for (const f of FRAMES) this.distances[f.id] = 0;
    this._elapsedS = 0;
    this.lastMs = nowMs;
    (this as { startedAt: Date }).startedAt = new Date(nowMs);
  }
}
