import { AU_KM, LIGHT_SPEED_KMS } from './constants';

const LIGHT_YEAR_KM = LIGHT_SPEED_KMS * 365.25 * 86400;

/** Familiar yardsticks, ascending. */
export const YARDSTICKS: readonly { label: string; km: number }[] = [
  { label: '서울–부산 직선거리', km: 325 },
  { label: '지구 지름', km: 12_742 },
  { label: '지구 둘레', km: 40_075 },
  { label: '1광초', km: LIGHT_SPEED_KMS },
  { label: '지구–달 거리', km: 384_400 },
  { label: '태양 지름', km: 1_392_700 },
  { label: '1광분', km: LIGHT_SPEED_KMS * 60 },
  { label: '지구–태양 거리(1 AU)', km: AU_KM },
  { label: '1광시', km: LIGHT_SPEED_KMS * 3600 },
  { label: '1광일', km: LIGHT_SPEED_KMS * 86400 },
  { label: '1광년', km: LIGHT_YEAR_KM },
];

const nf0 = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export function formatKm(km: number): string {
  if (km < 10) return `${nf2.format(km)} km`;
  if (km < 1000) return `${nf1.format(km)} km`;
  return `${nf0.format(km)} km`;
}

/** Compare a distance to the most meaningful familiar yardstick. */
export function compareToYardstick(km: number): string {
  if (km <= 0) return '';
  let chosen = YARDSTICKS[0];
  for (const y of YARDSTICKS) {
    if (km >= y.km) chosen = y;
    else break;
  }
  const ratio = km / chosen.km;
  if (ratio >= 1) {
    const txt = ratio < 10 ? nf1.format(ratio) : nf0.format(ratio);
    return `${chosen.label}의 ${txt}배`;
  }
  const pct = ratio * 100;
  const txt = pct < 1 ? nf2.format(pct) : pct < 10 ? nf1.format(pct) : nf0.format(pct);
  return `${chosen.label}의 ${txt}%`;
}

export function formatElapsed(totalS: number): string {
  const s = Math.floor(totalS);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts: string[] = [];
  if (d) parts.push(`${d}일`);
  if (h) parts.push(`${h}시간`);
  if (m) parts.push(`${m}분`);
  parts.push(`${sec}초`);
  return parts.join(' ');
}

/**
 * Pick a time-exaggeration factor (power of ten, >= 1) so that `elapsedS * k`
 * stays within ~30 % of the visual span of a view. This keeps the drawn trail
 * visible at any session length while remaining an honest, labelled multiple.
 */
export function pickExaggeration(elapsedS: number, visualSpanS: number): number {
  if (elapsedS <= 0 || !Number.isFinite(visualSpanS)) return 1;
  const raw = (0.3 * visualSpanS) / elapsedS;
  if (raw <= 1) return 1;
  return Math.pow(10, Math.floor(Math.log10(raw)));
}

const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
};

export function formatExaggeration(k: number): string {
  if (k <= 1) return '실제 비율';
  const exp = Math.round(Math.log10(k));
  if (exp <= 3) return `×${nf0.format(k)}`;
  const sup = String(exp).split('').map((c) => SUPERSCRIPT[c] ?? c).join('');
  return `×10${sup}`;
}
