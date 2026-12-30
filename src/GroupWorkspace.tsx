import { useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Check, ChevronLeft, Download, Plus } from "lucide-react";
import { cash, due, money, monthAt, monthLabel, paid } from "./domain";
import type { Group, State } from "./domain";

type Section = "overview" | "schedule" | "seats";
type GroupAction = "activate" | "complete" | "schedule" | "lift" | "seat";
const sections = [
  { id: "overview", label: "Overview" },
  { id: "schedule", label: "Monthly schedule" },
  { id: "seats", label: "Seats & collections" },
] as const;

function Metric({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <strong className="stat-value">{value}</strong>
      <p>{note}</p>
    </div>
  );
}

export default function GroupWorkspace({
  state,
  group,
  monthId,
  onMonthChange,
  onBack,
  onOpen,
  onRecord,
  onExport,
  onRemoveSeat,
  history,
  demo,
  busy,
}: {
  state: State;
  group: Group;
  monthId: string;
  onMonthChange: (id: string) => void;
  onBack: () => void;
  onOpen: (action: GroupAction) => void;
  onRecord: () => void;
  onExport: () => void;
  onRemoveSeat: (id: string) => Promise<void>;
  history: ReactNode;
  demo: boolean;
  busy: boolean;
}) {
  const [section, setSection] = useState<Section>("overview");
  const tabId = useId();
  const tabBar = useRef<HTMLDivElement>(null);
  const months = state.months
    .filter((m) => m.group_id === group.id)
    .sort((a, b) => a.number - b.number);
  const month = months.find((m) => m.id === monthId) ?? months[0];
  const seats = state.seats
    .filter((s) => s.group_id === group.id)
    .sort((a, b) => a.number - b.number);
  const memberName = (id: string) =>
    state.members.find((m) => m.id === id)?.name ?? "Unknown member";
  const seatName = (id: string | undefined) => {
    const seat = seats.find((s) => s.id === id);
    return seat
      ? `${memberName(seat.member_id)} · Seat ${seat.number}`
      : "Not selected";
  };
  const currentLift = state.lifts.find((l) => l.month_id === month?.id);
  const writeDisabled = demo || busy;
  const canActivate =
    group.status === "draft" && seats.length === group.count && !writeDisabled;
  function keyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    if (event.key === "ArrowRight" || event.key === "ArrowDown")
      next = (index + 1) % sections.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp")
      next = (index + sections.length - 1) % sections.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = sections.length - 1;
    else return;
    event.preventDefault();
    setSection(sections[next].id);
    const tabs =
      tabBar.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    tabs?.[next]?.focus();
  }
  function monthPicker(label: string) {
    return (
      <label className="field group-month-picker">
        {label}
        <select
          value={month?.id ?? ""}
          disabled={!months.length}
          onChange={(e) => onMonthChange(e.target.value)}
        >
          {months.map((m) => (
            <option key={m.id} value={m.id}>
              {monthLabel(m.month)} · Instalment {m.number}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="group-workspace">
      <button className="text-button back" onClick={onBack}>
        <ChevronLeft size={16} />
        All chit groups
      </button>
      <div
        className="group-tabs"
        role="tablist"
        aria-label="Chit group sections"
        ref={tabBar}
      >
        {sections.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`${tabId}-${item.id}-tab`}
            aria-controls={`${tabId}-${item.id}-panel`}
            aria-selected={section === item.id}
            tabIndex={section === item.id ? 0 : -1}
            className={section === item.id ? "group-tab active" : "group-tab"}
            onClick={() => setSection(item.id)}
            onKeyDown={(e) => keyDown(e, index)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section
        role="tabpanel"
        id={`${tabId}-overview-panel`}
        aria-labelledby={`${tabId}-overview-tab`}
        hidden={section !== "overview"}
        tabIndex={0}
      >
        {section === "overview" && (
          <>
            <section className="panel group-overview-card">
              <div className="group-summary">
                <div>
                  <span
                    className={`badge ${group.status === "active" ? "green" : ""}`}
                  >
                    {group.status}
                  </span>
                  <h2>
                    {money(group.value)}{" "}
                    <span>
                      · {group.count} seats · {group.count} months
                    </span>
                  </h2>
                  <p className="muted">
                    {monthLabel(group.start)} –{" "}
                    {monthLabel(monthAt(group.start, group.count - 1))}
                  </p>
                </div>
                <div className="heading-actions">
                  {group.status === "draft" && (
                    <button
                      className="primary"
                      disabled={!canActivate}
                      onClick={() => onOpen("activate")}
                    >
                      <Check size={16} />
                      Review & activate
                    </button>
                  )}
                  {group.status === "active" && (
                    <button
                      className="secondary"
                      disabled={writeDisabled}
                      onClick={() => onOpen("complete")}
                    >
                      Complete group
                    </button>
                  )}
                  <button className="secondary" onClick={onExport}>
                    <Download size={15} />
                    Export ledger
                  </button>
                </div>
              </div>
              <div className="stat-grid">
                <Metric
                  label="Before lifting / seat"
                  value={money(group.before)}
                  note="Monthly contribution"
                />
                <Metric
                  label="From lifting month / seat"
                  value={money(group.after)}
                  note="Higher rate includes lifting month"
                />
                <Metric
                  label="Group cash balance"
                  value={money(
                    cash(state.entries.filter((e) => e.group_id === group.id)),
                  )}
                  note="Net actual cash movement"
                />
                <Metric
                  label="Seats filled"
                  value={`${seats.length} / ${group.count}`}
                  note="One person may hold multiple seats"
                />
              </div>
              <div className="group-next-actions">
                <button
                  className="text-button"
                  onClick={() => setSection("schedule")}
                >
                  View monthly schedule
                </button>
                <button
                  className="text-button"
                  onClick={() => setSection("seats")}
                >
                  {group.status === "draft"
                    ? "Manage draft membership"
                    : "View seat collections"}
                </button>
              </div>
            </section>
            <details className="panel group-history">
              <summary>Group transaction history</summary>
              {history}
            </details>
          </>
        )}
      </section>

      <section
        role="tabpanel"
        id={`${tabId}-schedule-panel`}
        aria-labelledby={`${tabId}-schedule-tab`}
        hidden={section !== "schedule"}
        tabIndex={0}
      >
        {section === "schedule" && (
          <>
            <section className="panel">
              <div className="panel-heading group-controls">
                <div>
                  <h2>Monthly schedule</h2>
                  <p className="muted">
                    Choose one instalment to review its payout and recipient.
                  </p>
                </div>
                {monthPicker("Schedule month")}
              </div>
              {month ? (
                <>
                  <div className="panel-heading">
                    <div>
                      <p className="eyebrow">INSTALMENT {month.number}</p>
                      <h2>{monthLabel(month.month)}</h2>
                    </div>
                    <button
                      className="text-button"
                      disabled={
                        writeDisabled ||
                        group.status === "completed" ||
                        !!currentLift ||
                        state.entries.some((e) => e.month_id === month.id)
                      }
                      onClick={() => onOpen("schedule")}
                    >
                      Edit payout
                    </button>
                  </div>
                  <div className="month-detail">
                    <div>
                      <span className="muted">Scheduled payout · 10th</span>
                      <h2>{money(month.payout)}</h2>
                    </div>
                    <div>
                      <span className="muted">Lifted by</span>
                      <strong>{seatName(currentLift?.seat_id)}</strong>
                    </div>
                    <p className="fine">
                      Collections due 5th–10th. Selecting a recipient changes
                      their contribution from this month; it does not record a
                      payout.
                    </p>
                    <div className="heading-actions">
                      <button
                        className="secondary"
                        disabled={
                          writeDisabled ||
                          group.status !== "active" ||
                          !!currentLift
                        }
                        onClick={() => onOpen("lift")}
                      >
                        Select recipient
                      </button>
                      <button
                        className="primary"
                        disabled={writeDisabled || group.status !== "active"}
                        onClick={onRecord}
                      >
                        <Plus size={16} />
                        Record transaction
                      </button>
                      <button
                        className="text-button"
                        onClick={() => setSection("seats")}
                      >
                        View seat collections
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <p className="empty">
                  No instalments are available for this group.
                </p>
              )}
            </section>
            <details className="panel group-history">
              <summary>
                View full monthly schedule · {months.length} instalments
              </summary>
              <div
                className="table-wrap"
                role="region"
                aria-label="Full monthly schedule"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th>Instalment</th>
                      <th>Month</th>
                      <th>Scheduled payout</th>
                      <th>Recipient</th>
                    </tr>
                  </thead>
                  <tbody>
                    {months.map((m) => (
                      <tr key={m.id}>
                        <td>{m.number}</td>
                        <td>{monthLabel(m.month)}</td>
                        <td>{money(m.payout)}</td>
                        <td>
                          {seatName(
                            state.lifts.find((l) => l.month_id === m.id)
                              ?.seat_id,
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </section>

      <section
        role="tabpanel"
        id={`${tabId}-seats-panel`}
        aria-labelledby={`${tabId}-seats-tab`}
        hidden={section !== "seats"}
        tabIndex={0}
      >
        {section === "seats" &&
          (group.status === "draft" ? (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Draft membership</h2>
                  <p className="muted">
                    {seats.length} of {group.count} seats filled. Members can
                    hold multiple seats.
                  </p>
                </div>
                <button
                  className="primary"
                  disabled={writeDisabled || seats.length >= group.count}
                  onClick={() => onOpen("seat")}
                >
                  <Plus size={15} />
                  Add seat
                </button>
              </div>
              {!seats.length ? (
                <p className="empty">Add members to fill this group's seats.</p>
              ) : (
                <div className="member-chips">
                  {seats.map((seat) => (
                    <div key={seat.id}>
                      <span>{seatName(seat.id)}</span>
                      <button
                        className="text-button"
                        aria-label={`Remove ${memberName(seat.member_id)}, seat ${seat.number}`}
                        disabled={writeDisabled}
                        onClick={() => void onRemoveSeat(seat.id)}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="group-next-actions">
                <button
                  className="primary"
                  disabled={!canActivate}
                  onClick={() => onOpen("activate")}
                >
                  <Check size={16} />
                  Review & activate
                </button>
                <p className="muted">
                  Membership locks when the group activates.
                </p>
              </div>
            </section>
          ) : (
            <section className="panel">
              <div className="panel-heading group-controls">
                <div>
                  <h2>Seat collections</h2>
                  <p className="muted">
                    {month ? monthLabel(month.month) : "No instalment selected"}{" "}
                    · Amounts due, received and pending for each seat.
                  </p>
                </div>
                {monthPicker("Collection month")}
              </div>
              <div className="group-next-actions">
                <button
                  className="primary"
                  disabled={
                    writeDisabled || group.status !== "active" || !month
                  }
                  onClick={onRecord}
                >
                  <Plus size={15} />
                  Record collection
                </button>
                <button
                  className="text-button"
                  onClick={() => setSection("schedule")}
                >
                  View instalment
                </button>
                <span className="muted">
                  {seats.length} / {group.count} seats · Membership is locked
                </span>
              </div>
              <div
                className="table-wrap"
                role="region"
                aria-label="Seat collections"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Due</th>
                      <th>Received</th>
                      <th>Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {month &&
                      seats.map((seat) => (
                        <tr key={seat.id}>
                          <td>
                            {memberName(seat.member_id)}
                            <small>Seat {seat.number}</small>
                          </td>
                          <td>{money(due(state, seat, month))}</td>
                          <td>{money(paid(state, seat.id, month.id))}</td>
                          <td className="amount">
                            {money(
                              Math.max(
                                0,
                                due(state, seat, month) -
                                  paid(state, seat.id, month.id),
                              ),
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {!seats.length && (
                  <p className="empty">No seats have been assigned.</p>
                )}
              </div>
            </section>
          ))}
      </section>
    </div>
  );
}
