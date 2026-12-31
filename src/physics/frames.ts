import {
  CMB_V_KMS,
  EARTH_EQ_RADIUS_KM,
  EARTH_ROT_OMEGA,
  GALACTIC_PERIOD_S,
  GALACTIC_V_KMS,
  GALACTIC_V_RANGE_KMS,
  SIDEREAL_DAY_S,
  DEG,
} from './constants';
import { EARTH, heliocentricState } from './kepler';

export type FrameId = 'rotation' | 'orbit' | 'galaxy' | 'cmb';

export interface ObserverLocation {
  latitudeDeg: number;
  longitudeDeg: number;
}

export interface FrameDef {
  id: FrameId;
  /** Korean display name */
  name: string;
  nameEn: string;
  /** what the motion is measured against */
  reference: string;
  /** short speed label shown in the UI */
  speedLabel: string;
  color: number;
  cssColor: string;
  /** Period of the motion in seconds, if periodic. */
  periodS?: number;
  /** Instantaneous speed in km/s at the given time for the given observer. */
  speedKms(date: Date, observer: ObserverLocation): number;
  /** Sentence template; {d} is replaced by the formatted distance. */
  sentence(observer: ObserverLocation): string;
  note: string;
}

export function rotationSpeedKms(latitudeDeg: number): number {
  return EARTH_EQ_RADIUS_KM * EARTH_ROT_OMEGA * Math.cos(latitudeDeg * DEG);
}

export const FRAMES: readonly FrameDef[] = [
  {
    id: 'rotation',
    name: '지구 자전',
    nameEn: 'Earth rotation',
    reference: '지구 자전축 기준',
    speedLabel: '약 0.465 km/s (적도)',
    color: 0x4fd1ff,
    cssColor: '#4fd1ff',
    periodS: SIDEREAL_DAY_S,
    speedKms: (_date, obs) => rotationSpeedKms(obs.latitudeDeg),
    sentence: (obs) =>
      `위도 ${Math.abs(obs.latitudeDeg).toFixed(1)}°${obs.latitudeDeg < 0 ? 'S' : 'N'}의 당신은 자전축을 기준으로 약 {d} 이동했습니다.`,
    note: '적도 반지름 6,378 km, 항성일 86,164 s. 위도가 높을수록 느려집니다.',
  },
  {
    id: 'orbit',
    name: '지구 공전',
    nameEn: 'Earth orbit',
    reference: '태양 기준',
    speedLabel: '약 29.8 km/s',
    color: 0xffb648,
    cssColor: '#ffb648',
    periodS: 365.25636 * 86400,
    speedKms: (date) => heliocentricState(EARTH, date).speedKms,
    sentence: () => '지구는 태양을 중심으로 약 {d} 이동했습니다.',
    note: '케플러 궤도 요소(JPL)로 오늘 날짜의 실제 궤도 속도를 계산합니다. 근일점(1월 초) 30.3, 원일점(7월 초) 29.3 km/s.',
  },
  {
    id: 'galaxy',
    name: '은하 공전',
    nameEn: 'Galactic orbit',
    reference: '은하 중심 기준',
    speedLabel: `약 ${GALACTIC_V_RANGE_KMS[0]}~${GALACTIC_V_RANGE_KMS[1]} km/s`,
    color: 0xb48cff,
    cssColor: '#b48cff',
    periodS: GALACTIC_PERIOD_S,
    speedKms: () => GALACTIC_V_KMS,
    sentence: () => '태양계는 은하 중심을 기준으로 약 {d} 이동했습니다.',
    note: `채택값 ${GALACTIC_V_KMS} km/s, 은하 중심 거리 8.2 kpc. 한 바퀴 도는 데 약 2억 2천만 년.`,
  },
  {
    id: 'cmb',
    name: '우주배경복사',
    nameEn: 'CMB rest frame',
    reference: 'CMB 정지계 기준',
    speedLabel: '약 370 km/s',
    color: 0xff6f91,
    cssColor: '#ff6f91',
    speedKms: () => CMB_V_KMS,
    sentence: () => '태양계는 우주배경복사(CMB)를 기준으로 약 {d} 이동했습니다.',
    note: 'Planck 2018 쌍극자: 369.82 km/s, 은하좌표 l = 264.0°, b = 48.3° 방향(사자자리 부근).',
  },
];

export const FRAME_BY_ID: Record<FrameId, FrameDef> = Object.fromEntries(
  FRAMES.map((f) => [f.id, f]),
) as Record<FrameId, FrameDef>;
