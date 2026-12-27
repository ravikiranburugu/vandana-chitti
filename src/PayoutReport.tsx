import { money, monthLabel } from "./domain";
import type { State } from "./domain";

export default function PayoutReport({ state }: { state: State }) {
  const months = state.months.filter(
    (m) => state.groups.find((g) => g.id === m.group_id)?.status !== "draft",
  );
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Payout commitments</h2>
          <p className="muted">
            Scheduled obligations remain visible separately from cash on hand.
          </p>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Group / month</th>
              <th>Recipient</th>
              <th>Scheduled</th>
              <th>Paid</th>
              <th>Remaining</th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => {
              const group = state.groups.find((g) => g.id === month.group_id)!;
              const lift = state.lifts.find((l) => l.month_id === month.id);
              const seat = state.seats.find((s) => s.id === lift?.seat_id);
              const member = state.members.find(
                (m) => m.id === seat?.member_id,
              );
              const paid = state.entries
                .filter((e) => e.month_id === month.id && e.kind === "payout")
                .reduce((sum, e) => sum + e.amount, 0);
              return (
                <tr key={month.id}>
                  <td>
                    {group.name}
                    <small>{monthLabel(month.month)} · 10th</small>
                  </td>
                  <td>
                    {member
                      ? `${member.name} · Seat ${seat?.number}`
                      : "Not selected"}
                  </td>
                  <td>{money(month.payout)}</td>
                  <td>{money(paid)}</td>
                  <td className="amount">{money(month.payout - paid)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!months.length && (
          <p className="empty">
            Activate a group to see scheduled commitments.
          </p>
        )}
      </div>
    </section>
  );
}
