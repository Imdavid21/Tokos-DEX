import { describe, expect, it } from "vitest";
import { arrivalCdf, availYearsForStage, fitLognormal, normInv, qel, qelGrade } from "../src/index.js";

const sc = { id: "t", label: "t", medianYears: 10, sigma: 0.7 };

describe("qel", () => {
  it("fits the lognormal through both survey points", () => {
    const f = fitLognormal(10, 0.385, 15, 0.605);
    const s = { id: "g", label: "g", ...f };
    expect(arrivalCdf(s, 10)).toBeCloseTo(0.385, 3);
    expect(arrivalCdf(s, 15)).toBeCloseTo(0.605, 3);
    expect(normInv(0.5)).toBeCloseTo(0, 6);
  });
  it("is the full exposure when no migration ever happens", () => {
    const v = qel({ e0: 1, dormant: 1, halfLifeYears: 3, availYears: 0 }, sc);
    expect(v).toBeCloseTo(1, 3);
  });
  it("is zero when nothing is exposed", () => {
    expect(qel({ e0: 0, dormant: 0, halfLifeYears: 3, availYears: 5 }, sc)).toBe(0);
  });
  it("falls as the path arrives sooner and as adoption speeds up", () => {
    const slow = qel({ e0: 1, dormant: 0, halfLifeYears: 3, availYears: 8 }, sc);
    const soon = qel({ e0: 1, dormant: 0, halfLifeYears: 3, availYears: 2 }, sc);
    const fast = qel({ e0: 1, dormant: 0, halfLifeYears: 1, availYears: 2 }, sc);
    expect(soon).toBeLessThan(slow);
    expect(fast).toBeLessThan(soon);
  });
  it("matches the arrival probability when exposure is a step at tAvail with instant adoption", () => {
    const v = qel({ e0: 1, dormant: 0, halfLifeYears: 0.001, availYears: 10 }, sc);
    expect(v).toBeCloseTo(arrivalCdf(sc, 10), 2);
  });
  it("grades on the published bands and stage latency", () => {
    expect(qelGrade(0.005)).toBe("Q-A");
    expect(qelGrade(0.05)).toBe("Q-C");
    expect(qelGrade(0.5)).toBe("Q-E");
    expect(availYearsForStage(1, 1.5)).toBe(3);
    expect(availYearsForStage(4, 1.5)).toBe(0);
  });
});
