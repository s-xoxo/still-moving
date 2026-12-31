/** Physical constants and adopted reference values (SI-derived, km / s). */

export const AU_KM = 149_597_870.7;
/** Heliocentric gravitational parameter, km^3 / s^2 */
export const GM_SUN = 1.327_124_400_18e11;
export const J2000_JD = 2_451_545.0;
export const LIGHT_SPEED_KMS = 299_792.458;
export const KPC_KM = 3.085_677_581_491_367e16;

/** Earth rotation */
export const EARTH_EQ_RADIUS_KM = 6_378.137;
export const SIDEREAL_DAY_S = 86_164.0905;
export const EARTH_ROT_OMEGA = (2 * Math.PI) / SIDEREAL_DAY_S; // rad / s
/** Mean obliquity of the ecliptic at J2000, degrees */
export const OBLIQUITY_DEG = 23.439_291;

/** Solar System orbit around the Galactic Centre (adopted value within 220-240 km/s) */
export const GALACTIC_V_KMS = 230;
export const GALACTIC_V_RANGE_KMS: readonly [number, number] = [220, 240];
export const GALACTIC_R0_KPC = 8.2;
export const GALACTIC_OMEGA = GALACTIC_V_KMS / (GALACTIC_R0_KPC * KPC_KM); // rad / s
export const GALACTIC_PERIOD_S = (2 * Math.PI) / GALACTIC_OMEGA;

/** Solar System motion relative to the CMB rest frame (Planck 2018 dipole) */
export const CMB_V_KMS = 369.82;
export const CMB_DIPOLE_GAL = { lDeg: 264.021, bDeg: 48.253 } as const;

export const DEG = Math.PI / 180;
export const TWO_PI = Math.PI * 2;
