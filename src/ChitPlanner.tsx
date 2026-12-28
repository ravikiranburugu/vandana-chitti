import { useState } from "react";
import type { FormEvent } from "react";
import { money } from "./domain";
import { generateChitSchedule } from "./plannerCalculations";
import type { ChitSchedule } from "./plannerCalculations";

export default function ChitPlanner() {
  const [value, setValue] = useState(10000000);
  const [months, setMonths] = useState(20);
  const [schedule, setSchedule] = useState<ChitSchedule | null>(null);
  const [error, setError] = useState("");
  function invalidate() {
    setSchedule(null);
    setError("");
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      setSchedule(generateChitSchedule(value, months));
      setError("");
    } catch (e) {
      setSchedule(null);
      setError((e as Error).message);
    }
  }
  return (
    <div className="chit-planner">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Choose your chit</h2>
            <p className="muted">
              Select the amount and duration to see the complete payment and
              lift schedule.
            </p>
          </div>
        </div>
        <form className="planner-fields" onSubmit={submit}>
          <label className="field">
            Chit amount
            <select
              value={value}
              onChange={(e) => {
                setValue(Number(e.target.value));
                invalidate();
              }}
            >
              <option value={10000000}>₹1 lakh</option>
              <option value={20000000}>₹2 lakh</option>
              <option value={50000000}>₹5 lakh</option>
            </select>
          </label>
          <label className="field">
            Number of months
            <select
              value={months}
              onChange={(e) => {
                setMonths(Number(e.target.value));
                invalidate();
              }}
            >
              {[10, 20, 30].map((n) => (
                <option key={n} value={n}>
                  {n} months
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="primary planner-show">
            Show schedule
          </button>
        </form>
        <p className="planner-rule">
          Monthly payment = chit amount ÷ months. From the lifting month, the
          payment is 20% higher.
        </p>
      </section>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {!schedule && !error && (
        <section className="panel">
          <p className="planner-empty">
            Choose the chit amount and number of months, then click Show
            schedule. Payment rates and lift amounts will be calculated
            automatically.
          </p>
        </section>
      )}
      {schedule && (
        <>
          <dl
            className="planner-summary"
            aria-label="Schedule summary"
            aria-live="polite"
          >
            <div className="stat-card">
              <dt className="stat-label">Before lifting per month</dt>
              <dd className="stat-value">{money(schedule.before)}</dd>
              <dd className="planner-summary-note">
                Per seat, before the lifting month.
              </dd>
            </div>
            <div className="stat-card">
              <dt className="stat-label">From lifting month per month</dt>
              <dd className="stat-value">{money(schedule.after)}</dd>
              <dd className="planner-summary-note">
                Starts in the lifting month itself.
              </dd>
            </div>
            <div className="stat-card">
              <dt className="stat-label">Scheduled lift amounts</dt>
              <dd className="planner-lift-range">
                {money(schedule.rows[0].payout)} –{" "}
                {money(schedule.rows[schedule.months - 1].payout)}
              </dd>
              <dd className="planner-summary-note">
                First month through final month.
              </dd>
            </div>
          </dl>
          <section className="panel">
            <div className="panel-heading planner-heading">
              <div>
                <h2>Monthly payment and lift schedule</h2>
                <p className="muted">
                  Collections: 5th–10th · Scheduled lift payment: 10th
                </p>
              </div>
              <span className="badge">
                {schedule.months} months · {money(schedule.value)}
              </span>
            </div>
            <div
              className="table-wrap"
              role="region"
              aria-label="Monthly schedule"
              tabIndex={0}
            >
              <table className="planner-table">
                <caption className="planner-caption">
                  {money(schedule.value)} chit · {schedule.months} months ·
                  Payments shown per seat
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col">Before lifting amount</th>
                    <th scope="col">From lifting month amount</th>
                    <th scope="col">Lift amount</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.rows.map((row) => (
                    <tr key={row.month}>
                      <th scope="row">Month {row.month}</th>
                      <td>{money(schedule.before)}</td>
                      <td>{money(schedule.after)}</td>
                      <td className="amount">{money(row.payout)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="planner-footer">
              <p className="muted">
                A schedule preview only. This does not create a chit or record
                collections, payouts, expenses or fees.
              </p>
              <p className="fine">
                The first lift is the chit amount minus one before-lifting
                payment. Each later lift increases by the difference between the
                two monthly rates. Monthly rates are rounded to two decimals.
              </p>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
