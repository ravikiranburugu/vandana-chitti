import { useState } from "react";
import type { FormEvent } from "react";
import { changePassword } from "./api";
export default function PasswordPanel() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setError("");
    setNotice("");
    if (data.get("password") !== data.get("confirm")) {
      setError("New passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await changePassword(
        String(data.get("current")),
        String(data.get("password")),
      );
      form.reset();
      setNotice(
        "Password changed successfully. Use your new password next time you sign in.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to change password.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel password-panel">
      <div className="panel-heading">
        <h2>Change password</h2>
      </div>
      <form className="account-form" onSubmit={submit}>
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="success" role="status">
            {notice}
          </div>
        )}
        <label className="field">
          Current password
          <input
            name="current"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <label className="field">
          New password
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
          />
        </label>
        <label className="field">
          Confirm new password
          <input
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
          />
        </label>
        <p className="fine">
          Use 12–128 characters. Your current password is verified before the
          change.
        </p>
        <button className="primary" disabled={busy}>
          {busy ? "Changing…" : "Update password"}
        </button>
      </form>
    </section>
  );
}
