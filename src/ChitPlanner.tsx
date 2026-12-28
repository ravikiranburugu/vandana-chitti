import { useState } from "react";
import type { FormEvent } from "react";
import { money } from "./domain";
import { previewChit } from "./plannerCalculations";
import type { ChitPlanPreview } from "./plannerCalculations";

const emptyPayouts = () => Array<string>(30).fill("");

export default function ChitPlanner() {
  const [value, setValue] = useState(10000000);
  const [months, setMonths] = useState(20);
  const [before, setBefore] = useState("");
  const [after, setAfter] = useState("");
  const [liftingMonth, setLiftingMonth] = useState(1);
  const [payouts, setPayouts] = useState(emptyPayouts);
  const [preview, setPreview] = useState<ChitPlanPreview | null>(null);
  const [error, setError] = useState("");

  function invalidate() {
    setPreview(null);
    setError("");
  }
  function reset() {
    setValue(10000000);
    setMonths(20);
    setBefore("");
    setAfter("");
    setLiftingMonth(1);
    setPayouts(emptyPayouts());
    invalidate();
  }
  function sample() {
    setValue(10000000);
    setMonths(20);
    setBefore("5000");
    setAfter("6000");
    setLiftingMonth(1);
    setPayouts(
      Array.from({ length: 30 }, (_, i) =>
        i < 20 ? String(95000 + i * 1000) : "",
      ),
    );
    invalidate();
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      setPreview(
        previewChit({
          value,
          months,
          before,
          after,
          liftingMonth,
          payouts: payouts.slice(0, months),
        }),
      );
      setError("");
    } catch (e) {
      setPreview(null);
      setError((e as Error).message);
    }
  }

  return (
    <div className="chit-planner">
      <div className="callout">
        Preview only · This page does not create a chit, enrol members or record
        payments.
      </div>
      <form noValidate onSubmit={submit}>
        <section className="panel">
          <div className="panel-heading planner-heading">
            <div>
              <h2>Plan a new chit</h2>
              <p className="muted">
                Choose amount and duration, then enter your rates and monthly
                lift amounts.
              </p>
            </div>
            <button type="button" className="secondary" onClick={reset}>
              Clear planner
            </button>
          </div>
          <div className="planner-fields">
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
                  const next = Number(e.target.value);
                  setMonths(next);
                  setLiftingMonth(Math.min(liftingMonth, next));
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
            <label className="field">
              Preview lifting month
              <select
                value={liftingMonth}
                onChange={(e) => {
                  setLiftingMonth(Number(e.target.value));
                  invalidate();
                }}
              >
                {Array.from({ length: months }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Month {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Before lifting per month (₹)
              <input
                inputMode="decimal"
                required
                value={before}
                placeholder="Enter contribution"
                onChange={(e) => {
                  setBefore(e.target.value);
                  invalidate();
                }}
              />
            </label>
            <label className="field">
              From lifting month per month (₹)
              <input
                inputMode="decimal"
                required
                value={after}
                placeholder="Enter contribution"
                onChange={(e) => {
                  setAfter(e.target.value);
                  invalidate();
                }}
              />
            </label>
            <div className="planner-sample">
              <button type="button" className="secondary" onClick={sample}>
                Use ₹1 lakh / 20-month sample
              </button>
              <p className="fine">
                Loads only the supplied sample. Other combinations need manually
                entered values.
              </p>
            </div>
          </div>
          <p className="planner-note">
            The higher contribution starts in the lifting month itself. Changing
            amount or duration does not recalculate your entered rates or lift
            amounts.
          </p>
        </section>

        {preview && (
          <dl
            className="planner-summary"
            aria-label="Schedule summary"
            aria-live="polite"
          >
            <div className="stat-card">
              <dt className="stat-label">Total contributions for one seat</dt>
              <dd className="stat-value">{money(preview.totalContribution)}</dd>
              <dd className="planner-summary-note">
                Across {months} months, lifting in month {liftingMonth}.
              </dd>
            </div>
            <div className="stat-card">
              <dt className="stat-label">
                Lift amount in month {liftingMonth}
              </dt>
              <dd className="stat-value">{money(preview.selectedPayout)}</dd>
              <dd className="planner-summary-note">Your manually entered scheduled payout.</dd>
            </div>
            <div className="stat-card">
              <dt className="stat-label">Contribution in lifting month</dt>
              <dd className="stat-value">{money(preview.after)}</dd>
              <dd className="planner-summary-note">
                Applies from month {liftingMonth} through month {months}.
              </dd>
            </div>
          </dl>
        )}

        <section className="panel">
          <div className="panel-heading planner-heading">
            <div>
              <h2>Month-by-month schedule</h2>
              <p className="muted">
                Collections: 5th–10th · Scheduled lift payment: 10th
              </p>
            </div>
            <span className="badge">
              {months} months · {money(value)}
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
                Enter every month's lift amount, then select Preview schedule to
                calculate contributions for the chosen lifting month.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  <th scope="col">Before lifting</th>
                  <th scope="col">From lifting month</th>
                  <th scope="col">Lift amount (₹)</th>
                  <th scope="col">Your contribution</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: months }, (_, i) => (
                  <tr
                    key={i}
                    className={
                      i + 1 === liftingMonth ? "planner-selected" : undefined
                    }
                  >
                    <th scope="row">
                      Month {i + 1}
                      {i + 1 === liftingMonth && <small>Lifting month</small>}
                    </th>
                    <td>{preview ? money(preview.before) : "—"}</td>
                    <td>{preview ? money(preview.after) : "—"}</td>
                    <td>
                      <input
                        aria-label={`Month ${i + 1} lift amount (₹)`}
                        inputMode="decimal"
                        required
                        placeholder="Enter lift amount"
                        value={payouts[i]}
                        onChange={(e) => {
                          setPayouts((current) =>
                            current.map((p, index) =>
                              index === i ? e.target.value : p,
                            ),
                          );
                          invalidate();
                        }}
                      />
                    </td>
                    <td className="amount">
                      {preview ? money(preview.rows[i].contribution) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="planner-footer">
            {error && (
              <div className="alert" role="alert">
                {error}
              </div>
            )}
            {!preview && !error && (
              <p className="muted">
                No calculated preview yet. Enter your amounts or load the
                labelled sample.
              </p>
            )}
            <button type="submit" className="primary">
              Preview schedule
            </button>
            <p className="fine">
              This is a schedule for one seat, not a payment receipt or cash
              balance. Enter the payout each recipient will receive; separate
              expenses and fees are not calculated here.
            </p>
          </div>
        </section>
      </form>
    </div>
  );
}
