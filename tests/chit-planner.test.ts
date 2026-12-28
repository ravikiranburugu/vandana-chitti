import { describe, expect, it } from "vitest";
import { generateChitSchedule } from "../src/plannerCalculations";

describe("automatic chit schedules", () => {
  it("reproduces every payment rate and lift amount in the supplied ₹1 lakh / 20-month sample", () => {
    const schedule = generateChitSchedule(10000000, 20);
    expect(schedule.before).toBe(500000);
    expect(schedule.after).toBe(600000);
    expect(schedule.rows).toEqual(
      Array.from({ length: 20 }, (_, index) => ({
        month: index + 1,
        payout: (95000 + index * 1000) * 100,
      })),
    );
  });
  it("generates the approved ₹2 lakh / 10-month example without manual amounts", () => {
    const schedule = generateChitSchedule(20000000, 10);
    expect(schedule.before).toBe(2000000);
    expect(schedule.after).toBe(2400000);
    expect(schedule.rows[0].payout).toBe(18000000);
    expect(schedule.rows[9].payout).toBe(21600000);
  });
  it.each([10000000, 20000000, 50000000])(
    "generates complete schedules for all durations at %i paise",
    (value) => {
      for (const months of [10, 20, 30]) {
        const schedule = generateChitSchedule(value, months);
        expect(schedule.rows).toHaveLength(months);
        expect(schedule.rows.map((row) => row.month)).toEqual(
          Array.from({ length: months }, (_, i) => i + 1),
        );
        expect(schedule.before).toBe(Math.round(value / months));
        expect(
          schedule.rows.every((row) => Number.isSafeInteger(row.payout)),
        ).toBe(true);
        expect(schedule.rows[1].payout - schedule.rows[0].payout).toBe(
          schedule.after - schedule.before,
        );
      }
    },
  );
  it("rounds rates to paise before applying a consistent monthly lift increment", () => {
    const schedule = generateChitSchedule(10000000, 30);
    expect(schedule.before).toBe(333333);
    expect(schedule.after).toBe(400000);
    expect(schedule.rows[0].payout).toBe(9666667);
    expect(schedule.rows[29].payout).toBe(11600010);
    expect(
      new Set(
        schedule.rows
          .slice(1)
          .map((row, i) => row.payout - schedule.rows[i].payout),
      ),
    ).toEqual(new Set([66667]));
  });
  it.each([
    [30000000, 20],
    [10000000, 12],
    [0, 20],
    [10000000, 0],
  ])("rejects unsupported amount/duration inputs %i/%i", (value, months) => {
    expect(() => generateChitSchedule(value, months)).toThrow();
  });
});
