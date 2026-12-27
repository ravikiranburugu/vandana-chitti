import { useState } from "react";
import { due, money, monthLabel, paid, today } from "./domain";
import type { State } from "./domain";
import PasswordPanel from "./PasswordPanel";
export default function MemberPortal({
  state,
  onLogout,
  onRefresh,
  error,
}: {
  state: State;
  onLogout: () => void;
  onRefresh: () => void;
  error: string;
}) {
  const [password, setPassword] = useState(false);
  const date = today();
  const rows = state.seats.flatMap((seat) =>
    state.months
      .filter((m) => m.group_id === seat.group_id)
      .map((month) => ({
        seat,
        month,
        due: due(state, seat, month),
        paid: paid(state, seat.id, month.id),
      })),
  );
  const remaining = (row: (typeof rows)[number]) =>
    Math.max(0, row.due - row.paid);
  const payable = rows.filter((r) => `${r.month.month.slice(0, 7)}-05` <= date);
  const overdue = rows.filter((r) => `${r.month.month.slice(0, 7)}-10` < date);
  const collected = state.entries
    .filter((e) => e.kind === "collection")
    .reduce((sum, e) => sum + e.amount, 0);
  return (
    <div className="member-shell">
      <header className="member-header">
        <div className="brand">
          <span className="brand-mark">V</span>
          <div>
            Vandana<span>MEMBER WORKSPACE</span>
          </div>
        </div>
        <div className="heading-actions">
          <button className="secondary" onClick={() => setPassword(!password)}>
            {password ? "My chits" : "Change password"}
          </button>
          <button className="secondary" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </header>
      <main className="content">
        <div className="page-heading">
          <div>
            <p className="eyebrow">YOUR CHITS, YOUR RECORDS</p>
            <h1>
              {password
                ? "Account security"
                : `Welcome, ${state.members[0]?.name ?? "member"}`}
            </h1>
            <p className="muted">
              Only your seats, payments and balances are shown here.
            </p>
          </div>
          <button className="secondary" onClick={onRefresh}>
            Refresh records
          </button>
        </div>
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        {password ? (
          <PasswordPanel />
        ) : (
          <>
            <div className="stat-grid">
              <section className="stat-card">
                <div className="stat-label">Your chit groups</div>
                <strong className="stat-value">{state.groups.length}</strong>
                <p>{state.seats.length} seats held by you</p>
              </section>
              <section className="stat-card">
                <div className="stat-label">Payments received</div>
                <strong className="stat-value">{money(collected)}</strong>
                <p>Your contributions, net of reversals</p>
              </section>
              <section className="stat-card">
                <div className="stat-label">
                  Pending through current collection window
                </div>
                <strong className="stat-value">
                  {money(payable.reduce((sum, r) => sum + remaining(r), 0))}
                </strong>
                <p>Excludes future collection windows</p>
              </section>
              <section className="stat-card warning">
                <div className="stat-label">Overdue amount</div>
                <strong className="stat-value">
                  {money(overdue.reduce((sum, r) => sum + remaining(r), 0))}
                </strong>
                <p>Unpaid after the 10th</p>
              </section>
            </div>
            {!state.groups.length && (
              <section className="panel">
                <p className="empty">
                  No active or completed chits are linked to your member record
                  yet.
                </p>
              </section>
            )}
            {state.groups.map((group) => (
              <section className="panel" key={group.id}>
                <div className="panel-heading">
                  <div>
                    <h2>{group.name}</h2>
                    <p className="muted">
                      {money(group.value)} · {group.count} months ·{" "}
                      {group.status}
                    </p>
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Instalment</th>
                        <th>Your seat</th>
                        <th>Contribution</th>
                        <th>Received</th>
                        <th>Remaining</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows
                        .filter((r) => r.seat.group_id === group.id)
                        .map((r) => (
                          <tr key={`${r.seat.id}-${r.month.id}`}>
                            <td>
                              {monthLabel(r.month.month)}
                              <small>Pay 5th–10th</small>
                            </td>
                            <td>
                              Seat {r.seat.number}
                              {state.lifts.some(
                                (l) =>
                                  l.seat_id === r.seat.id &&
                                  l.month_id === r.month.id,
                              ) && <small>Your lifting month</small>}
                            </td>
                            <td>{money(r.due)}</td>
                            <td>{money(r.paid)}</td>
                            <td className="amount">{money(remaining(r))}</td>
                            <td>
                              {remaining(r) === 0
                                ? "Paid"
                                : `${r.month.month.slice(0, 7)}-10` < date
                                  ? "Overdue"
                                  : `${r.month.month.slice(0, 7)}-05` <= date
                                    ? "Pending"
                                    : "Upcoming"}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
            <section className="panel">
              <div className="panel-heading">
                <h2>Your payment history</h2>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Group / instalment</th>
                      <th>Seat</th>
                      <th>Transaction</th>
                      <th>Amount</th>
                      <th>Method / reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...state.entries].reverse().map((entry) => (
                      <tr key={entry.id}>
                        <td>{entry.date}</td>
                        <td>
                          {
                            state.groups.find((g) => g.id === entry.group_id)
                              ?.name
                          }
                          <small>
                            {state.months
                              .find((m) => m.id === entry.month_id)
                              ?.month.slice(0, 7)}
                          </small>
                        </td>
                        <td>
                          {
                            state.seats.find((s) => s.id === entry.seat_id)
                              ?.number
                          }
                        </td>
                        <td>
                          {entry.kind === "payout"
                            ? "Payout received"
                            : "Contribution"}
                          {entry.reverses && <small>Reversal</small>}
                        </td>
                        <td>{money(entry.amount)}</td>
                        <td>
                          {entry.method}
                          <small>{entry.reference || "—"}</small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!state.entries.length && (
                  <p className="empty">No payments recorded yet.</p>
                )}
              </div>
            </section>
            <p className="fine">
              The higher contribution starts in your lifting month. Future
              amounts reflect the recipients selected so far. Contact the office
              about missing payments or account recovery.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
