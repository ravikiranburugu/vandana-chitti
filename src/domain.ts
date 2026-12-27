export type Group = {
  id: string;
  name: string;
  value: number;
  count: number;
  start: string;
  before: number;
  after: number;
  status: "draft" | "active" | "completed";
};
export type Member = { id: string; name: string; phone: string };
export type Seat = {
  id: string;
  group_id: string;
  member_id: string;
  number: number;
};
export type Month = {
  id: string;
  group_id: string;
  number: number;
  month: string;
  payout: number;
};
export type Lift = {
  id: string;
  group_id: string;
  month_id: string;
  seat_id: string;
};
export type Entry = {
  id: string;
  group_id: string;
  month_id: string | null;
  seat_id: string | null;
  kind: "collection" | "payout" | "expense" | "funding";
  amount: number;
  date: string;
  method: string;
  reference: string;
  note: string;
  reverses: string | null;
  created_at: string;
};
export type Audit = {
  id: string;
  action: string;
  created_at: string;
  actor: string;
  details: Record<string, unknown>;
};
export type State = {
  groups: Group[];
  members: Member[];
  seats: Seat[];
  months: Month[];
  lifts: Lift[];
  entries: Entry[];
  audit: Audit[];
};
export const emptyState = (): State => ({
  groups: [],
  members: [],
  seats: [],
  months: [],
  lifts: [],
  entries: [],
  audit: [],
});
export const money = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
export function paise(value: string): number {
  if (!/^\d+(\.\d{1,2})?$/.test(value))
    throw new Error("Enter a positive amount with at most two decimal places.");
  const [whole, fraction = ""] = value.split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(result) || result <= 0 || result > 1000000000)
    throw new Error("Amount must be between ₹0.01 and ₹1 crore.");
  return result;
}
export function monthAt(start: string, offset: number) {
  const date = new Date(`${start.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
}
export const monthLabel = (month: string) =>
  new Date(`${month.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export function due(state: State, seat: Seat, month: Month) {
  const group = state.groups.find((g) => g.id === seat.group_id)!;
  const lift = state.lifts.find((l) => l.seat_id === seat.id);
  const liftedMonth = state.months.find((m) => m.id === lift?.month_id);
  return liftedMonth && liftedMonth.number <= month.number
    ? group.after
    : group.before;
}
export function paid(state: State, seatId: string, monthId: string) {
  return state.entries
    .filter(
      (e) =>
        e.kind === "collection" &&
        e.seat_id === seatId &&
        e.month_id === monthId,
    )
    .reduce((sum, e) => sum + e.amount, 0);
}
export function cash(entries: Entry[]) {
  return entries.reduce(
    (sum, e) =>
      sum + (["collection", "funding"].includes(e.kind) ? e.amount : -e.amount),
    0,
  );
}
export function arrears(state: State, date: string, groupId?: string) {
  return state.months
    .filter(
      (m) =>
        (!groupId || m.group_id === groupId) &&
        `${m.month.slice(0, 7)}-10` < date &&
        state.groups.find((g) => g.id === m.group_id)?.status !== "draft",
    )
    .flatMap((month) =>
      state.seats
        .filter((s) => s.group_id === month.group_id)
        .map((seat) => ({
          seat,
          month,
          amount: Math.max(
            0,
            due(state, seat, month) - paid(state, seat.id, month.id),
          ),
        })),
    )
    .filter((x) => x.amount > 0);
}
export function csv(rows: (string | number)[][]) {
  return rows
    .map((row) =>
      row
        .map((value) => {
          const text = String(value);
          const safe =
            typeof value === "string" && /^[=+\-@\t\r]/.test(text)
              ? `'${text}`
              : text;
          return `"${safe.replaceAll('"', '""')}"`;
        })
        .join(","),
    )
    .join("\r\n");
}
