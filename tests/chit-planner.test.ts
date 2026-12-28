import { describe, expect, it } from "vitest";
import { previewChit } from "../src/plannerCalculations";
import type { ChitPlanInput } from "../src/plannerCalculations";

const sample = (): ChitPlanInput => ({
  value: 10000000,
  months: 20,
  before: "5000",
  after: "6000",
  liftingMonth: 6,
  payouts: Array.from({ length: 20 }, (_, i) => String(95000 + i * 1000)),
});

describe("new chit schedule previews", () => {
  it("applies the higher contribution in the selected lifting month and preserves the sample payouts", () => {
    const plan = previewChit(sample());
    expect(plan.rows).toHaveLength(20);
    expect(plan.rows[4]).toEqual({
      month: 5,
      contribution: 500000,
      payout: 9900000,
    });
    expect(plan.rows[5]).toEqual({
      month: 6,
      contribution: 600000,
      payout: 10000000,
    });
    expect(plan.totalContribution).toBe(11500000);
    expect(plan.selectedPayout).toBe(10000000);
    expect(plan.rows[19].payout).toBe(11400000);
  });
  it("handles lifting in the first and final month without shifting the contribution transition", () => {
    const first = previewChit({ ...sample(), liftingMonth: 1 });
    expect(first.rows.every((row) => row.contribution === 600000)).toBe(true);
    expect(first.totalContribution).toBe(12000000);
    expect(first.selectedPayout).toBe(9500000);
    const last = previewChit({ ...sample(), liftingMonth: 20 });
    expect(last.rows.filter((row) => row.contribution === 500000)).toHaveLength(
      19,
    );
    expect(last.totalContribution).toBe(10100000);
    expect(last.selectedPayout).toBe(11400000);
  });
  it("uses exact manually entered paise without extrapolating from chit value or duration", () => {
    const input: ChitPlanInput = {
      value: 20000000,
      months: 10,
      before: "10000.10",
      after: "12000.20",
      liftingMonth: 4,
      payouts: Array(10).fill("173451.25"),
    };
    const plan = previewChit(input);
    expect(plan.totalContribution).toBe(11400170);
    expect(plan.selectedPayout).toBe(17345125);
    expect(previewChit({ ...input, value: 50000000 })).toEqual(plan);
  });
  it.each([
    [{ before: "" }, "Before-lifting"],
    [{ after: "0" }, "From-lifting-month"],
    [{ after: "4999" }, "at least"],
    [{ payouts: Array(20).fill("95000.001") }, "Month 1 lift amount"],
    [{ payouts: Array(19).fill("95000") }, "each month"],
    [{ payouts: [...Array(19).fill("95000"), ""] }, "Month 20 lift amount"],
    [{ liftingMonth: 0 }, "lifting month"],
    [{ liftingMonth: 21 }, "lifting month"],
    [{ months: 12 }, "10, 20 or 30"],
    [{ value: 30000000 }, "₹1 lakh"],
  ] as [Partial<ChitPlanInput>, string][])(
    "rejects incomplete or invalid values: %j",
    (overrides, message) => {
      expect(() => previewChit({ ...sample(), ...overrides })).toThrow(message);
    },
  );
});
