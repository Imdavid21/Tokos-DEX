/**
 * Quantum Expected Loss (QEL), method v0.1.
 *
 * QEL = integral of E(t) f(t) dt, where f is the density of the year a cryptographically relevant quantum
 * computer arrives (years from the reference date) and E(t) is the share of value still exposed in that year.
 *   E(t) = E0                                        for t <= tAvail
 *   E(t) = D + (E0 - D) * 2^(-(t - tAvail) / h)      for t >  tAvail
 * tAvail is when a post-quantum path is live on the entity, E0 the share of value whose key is exposed,
 * h the adoption half-life and D the dormant floor that never migrates.
 */

export interface ArrivalScenario {
  id: string;
  label: string;
  /** Median arrival, years from the reference date. */
  medianYears: number;
  /** Lognormal sigma of the arrival time. */
  sigma: number;
}

export interface QelParams {
  e0: number;
  dormant: number;
  halfLifeYears: number;
  /** Years from the reference date until a post-quantum path is live. 0 when already live. */
  availYears: number;
}

const erf = (x: number): number => {
  const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
};
export const normCdf = (z: number): number => 0.5 * (1 + erf(z / Math.SQRT2));

/** Acklam inverse normal CDF. */
export function normInv(p: number): number {
  if (!(p > 0 && p < 1)) throw new Error("p must be in (0,1)");
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1); }
  if (p > 1 - lo) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}

/** Lognormal fit through two (years, cumulative probability) points. */
export function fitLognormal(t1: number, p1: number, t2: number, p2: number): { medianYears: number; sigma: number } {
  const z1 = normInv(p1), z2 = normInv(p2);
  const sigma = (Math.log(t2) - Math.log(t1)) / (z2 - z1);
  const mu = Math.log(t1) - z1 * sigma;
  return { medianYears: Math.exp(mu), sigma };
}

export const arrivalCdf = (s: ArrivalScenario, t: number): number => (t <= 0 ? 0 : normCdf((Math.log(t) - Math.log(s.medianYears)) / s.sigma));

export function exposure(p: QelParams, t: number): number {
  if (t <= p.availYears) return p.e0;
  return p.dormant + (p.e0 - p.dormant) * Math.pow(2, -(t - p.availYears) / p.halfLifeYears);
}

/** Expected exposed share at arrival, integrated on a fine grid out to 200 years. Mass beyond the grid is counted at the final exposure. */
export function qel(p: QelParams, s: ArrivalScenario): number {
  const step = 0.02, max = 200;
  let acc = 0, prev = 0;
  for (let t = step; t <= max + 1e-9; t += step) {
    const c = arrivalCdf(s, t);
    acc += exposure(p, t - step / 2) * (c - prev);
    prev = c;
  }
  acc += exposure(p, max) * (1 - prev);
  return acc;
}

export const QEL_GRADES = [
  { grade: "Q-A", below: 0.01 },
  { grade: "Q-B", below: 0.05 },
  { grade: "Q-C", below: 0.15 },
  { grade: "Q-D", below: 0.35 },
  { grade: "Q-E", below: Infinity },
] as const;

export const qelGrade = (v: number): string => QEL_GRADES.find((g) => v < g.below)!.grade;

/** Years until a post-quantum path is live: zero at stage 3 or higher, else remaining stages times the per-stage latency. */
export const availYearsForStage = (stage: number, yearsPerStage: number): number => Math.max(0, 3 - stage) * yearsPerStage;
