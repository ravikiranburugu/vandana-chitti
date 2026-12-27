import { describe, expect, it } from "vitest";
import { arrears, cash, csv, due, monthAt, paid, paise } from "../src/domain";
import { demoState } from "../src/demo";

describe("chit calculations", () => {
  it("reproduces all 20 sample payouts, and ends September 2028", () => {
    const state = demoState();
    expect(state.months.map((m) => m.payout)).toEqual(
      Array.from({ length: 20 }, (_, i) => (95000 + i * 1000) * 100),
    );
    expect(state.months[19].month).toBe("2028-09-01");
    expect(monthAt("2027-12-01", 2)).toBe("2028-02-01");
  });
  it("changes only the lifted seat contribution starting in the lifting month", () => {
    const s = demoState();
    s.seats[1].member_id = s.seats[0].member_id;
    s.lifts.push({
      id: "lift",
      group_id: s.groups[0].id,
      month_id: s.months[2].id,
      seat_id: s.seats[0].id,
    });
    expect(due(s, s.seats[0], s.months[1])).toBe(500000);
    expect(due(s, s.seats[0], s.months[2])).toBe(600000);
    expect(due(s, s.seats[0], s.months[3])).toBe(600000);
    expect(due(s, s.seats[1], s.months[3])).toBe(500000);
  });
  it("supports partial collections, reversals, and the end of the 10th as the arrears cutoff", () => {
    const s = demoState();
    s.entries.push({
      id: "entry",
      group_id: s.groups[0].id,
      month_id: s.months[0].id,
      seat_id: s.seats[0].id,
      kind: "collection",
      amount: 200000,
      date: "2027-02-05",
      method: "Cash",
      reference: "",
      note: "",
      reverses: null,
      created_at: "2027-02-05",
    });
    expect(paid(s, s.seats[0].id, s.months[0].id)).toBe(200000);
    expect(arrears(s, "2027-02-10")).toHaveLength(0);
    expect(
      arrears(s, "2027-02-11").find((x) => x.seat.id === s.seats[0].id)?.amount,
    ).toBe(300000);
    s.entries.push({
      ...s.entries[0],
      id: "reversal",
      amount: -200000,
      reverses: "entry",
    });
    expect(paid(s, s.seats[0].id, s.months[0].id)).toBe(0);
    expect(cash(s.entries)).toBe(0);
  });
  it("parses exact decimal amounts and rejects invalid money", () => {
    expect(paise("5000.01")).toBe(500001);
    expect(paise("0.10")).toBe(10);
    for (const value of [
      "0",
      "-1",
      "Infinity",
      "5.001",
      "1e4",
      "1,000",
      "10000001",
    ])
      expect(() => paise(value)).toThrow();
  });
  it("protects spreadsheet exports from formula injection and escapes quotes", () => {
    expect(csv([['=HYPERLINK("evil")', 5000]])).toBe(
      '"\'=HYPERLINK(""evil"")","5000"',
    );
  });
});
