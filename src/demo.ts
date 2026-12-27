import { emptyState, monthAt } from "./domain";
import type { State } from "./domain";
export function demoState(): State {
  const state = emptyState();
  state.groups.push({
    id: "demo-group",
    name: "Vandana · 1 Lakh Chitti",
    value: 10000000,
    count: 20,
    start: "2027-02-01",
    before: 500000,
    after: 600000,
    status: "active",
  });
  for (let i = 1; i <= 20; i++) {
    state.members.push({
      id: `member-${i}`,
      name: `Sample Member ${String(i).padStart(2, "0")}`,
      phone: "",
    });
    state.seats.push({
      id: `seat-${i}`,
      group_id: "demo-group",
      member_id: `member-${i}`,
      number: i,
    });
    state.months.push({
      id: `month-${i}`,
      group_id: "demo-group",
      number: i,
      month: monthAt("2027-02-01", i - 1),
      payout: (94000 + i * 1000) * 100,
    });
  }
  return state;
}
