import { describe, expect, it } from 'vitest';
import { AU_KM, GALACTIC_PERIOD_S } from './constants';
import { compareToYardstick, formatExaggeration, formatKm, pickExaggeration } from './format';
import { FRAME_BY_ID, rotationSpeedKms } from './frames';
import { EARTH, PLANETS, heliocentricState, solveKepler } from './kepler';
import { MotionTracker } from './tracker';

describe('Earth rotation', () => {
  it('is about 0.465 km/s at the equator and zero at the poles', () => {
    expect(rotationSpeedKms(0)).toBeCloseTo(0.4651, 3);
    expect(rotationSpeedKms(90)).toBeCloseTo(0, 6);
    expect(rotationSpeedKms(37.5)).toBeCloseTo(0.4651 * Math.cos((37.5 * Math.PI) / 180), 3);
  });
});

describe('Kepler', () => {
  it('solves Kepler equation', () => {
    const e = 0.0167;
    const M = 1.2;
    const E = solveKepler(M, e);
    expect(E - e * Math.sin(E)).toBeCloseTo(M, 12);
  });

  it('puts Earth near 1 AU with speed within 29.3-30.3 km/s all year', () => {
    for (let m = 0; m < 12; m++) {
      const s = heliocentricState(EARTH, new Date(Date.UTC(2026, m, 15)));
      expect(s.r).toBeGreaterThan(0.983);
      expect(s.r).toBeLessThan(1.017);
      expect(s.speedKms).toBeGreaterThan(29.25);
      expect(s.speedKms).toBeLessThan(30.35);
    }
  });

  it('is faster at perihelion (early January) than aphelion (early July)', () => {
    const jan = heliocentricState(EARTH, new Date(Date.UTC(2026, 0, 3)));
    const jul = heliocentricState(EARTH, new Date(Date.UTC(2026, 6, 5)));
    expect(jan.speedKms).toBeGreaterThan(30.2);
    expect(jul.speedKms).toBeLessThan(29.4);
    expect(jan.r).toBeLessThan(jul.r);
  });

  it('gives a sidereal year of about 365.26 days', () => {
    const s = heliocentricState(EARTH, new Date(Date.UTC(2026, 0, 1)));
    expect(s.periodS / 86400).toBeCloseTo(365.256, 1);
  });

  it('places the Sun roughly toward ecliptic longitude 280° at the winter solstice', () => {
    // Earth heliocentric longitude ≈ 100° on Dec 21, so the Sun seen from Earth is near 280° (270° + a bit).
    const s = heliocentricState(EARTH, new Date(Date.UTC(2026, 11, 21, 12)));
    const lonDeg = ((Math.atan2(s.y, s.x) * 180) / Math.PI + 360) % 360;
    expect(lonDeg).toBeGreaterThan(87);
    expect(lonDeg).toBeLessThan(93);
  });

  it('keeps every planet at a sensible heliocentric distance', () => {
    for (const p of PLANETS) {
      const s = heliocentricState(p, new Date(Date.UTC(2026, 5, 1)));
      expect(s.r).toBeGreaterThan(p.a * (1 - p.e) * 0.99);
      expect(s.r).toBeLessThan(p.a * (1 + p.e) * 1.01);
    }
  });
});

describe('Galaxy', () => {
  it('orbital period is about 220 million years', () => {
    const years = GALACTIC_PERIOD_S / (365.25 * 86400);
    expect(years / 1e6).toBeGreaterThan(200);
    expect(years / 1e6).toBeLessThan(240);
  });
});

describe('MotionTracker', () => {
  it('accumulates the headline numbers after 60 s', () => {
    const t0 = Date.UTC(2026, 11, 31, 0, 0, 0);
    const tr = new MotionTracker({ latitudeDeg: 0, longitudeDeg: 0 }, t0);
    for (let i = 1; i <= 60; i++) tr.tick(t0 + i * 1000);
    expect(tr.elapsedS).toBeCloseTo(60, 6);
    expect(tr.distanceKm('rotation')).toBeCloseTo(27.9, 0);
    // ~1,788 km headline; Dec 31 is near perihelion, so slightly faster.
    expect(tr.distanceKm('orbit')).toBeGreaterThan(1780);
    expect(tr.distanceKm('orbit')).toBeLessThan(1820);
    expect(tr.distanceKm('galaxy')).toBeCloseTo(13_800, -2);
    expect(tr.distanceKm('cmb')).toBeCloseTo(22_189, 0);
  });

  it('never sums frames together', () => {
    const t0 = 0;
    const tr = new MotionTracker({ latitudeDeg: 0, longitudeDeg: 0 }, t0);
    tr.tick(1000);
    const snap = tr.snapshot();
    expect(Object.keys(snap).sort()).toEqual(['cmb', 'galaxy', 'orbit', 'rotation']);
    expect(snap.cmb).toBeCloseTo(FRAME_BY_ID.cmb.speedKms(new Date(500), tr.observer), 9);
  });

  it('reset clears distances', () => {
    const tr = new MotionTracker({ latitudeDeg: 0, longitudeDeg: 0 }, 0);
    tr.tick(5000);
    tr.reset(5000);
    expect(tr.elapsedS).toBe(0);
    expect(tr.distanceKm('galaxy')).toBe(0);
  });
});

describe('format', () => {
  it('formats km with Korean grouping', () => {
    expect(formatKm(1788.4)).toBe('1,788 km');
    expect(formatKm(27.9)).toBe('27.9 km');
    expect(formatKm(0.465)).toBe('0.47 km');
  });

  it('compares to yardsticks', () => {
    expect(compareToYardstick(13_800)).toBe('지구 지름의 1.1배');
    expect(compareToYardstick(AU_KM * 2)).toBe('지구–태양 거리(1 AU)의 2.0배');
    expect(compareToYardstick(100)).toContain('서울–부산');
  });

  it('picks a power-of-ten exaggeration that fits the view', () => {
    expect(pickExaggeration(0, 86164)).toBe(1);
    expect(pickExaggeration(60, 86164)).toBe(100); // 6000 s of a day
    expect(pickExaggeration(60, GALACTIC_PERIOD_S)).toBe(1e13);
    expect(pickExaggeration(10_000, 1000)).toBe(1);
    expect(formatExaggeration(1)).toBe('실제 비율');
    expect(formatExaggeration(100)).toBe('×100');
    expect(formatExaggeration(1e13)).toBe('×10¹³');
  });
});
