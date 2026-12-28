import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { listAccounts, manageAccount } from "./api";
import { checkPassword, normalizeEmail } from "./identity";
import type { Account } from "./identity";
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Account operation failed. Please retry.";
export default function AccountManagement() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reset, setReset] = useState<Account | null>(null);
  const lock = useRef(false);
  const refresh = useCallback(async () => {
    setAccounts(await listAccounts());
  }, []);
  useEffect(() => {
    let cancelled = false;
    void listAccounts()
      .then((a) => {
        if (!cancelled) setAccounts(a);
      })
      .catch((e) => {
        if (!cancelled) setError(message(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const password = String(data.get("password") ?? "");
      checkPassword(password);
      await manageAccount(
        reset
          ? {
              action: "reset_password",
              user_id: reset.user_id,
              password,
            }
          : {
              action: "create",
              role: "staff",
              member_id: null,
              name: String(data.get("name") ?? ""),
              identifier: normalizeEmail(String(data.get("identifier") ?? "")),
              password,
            },
      );
      await refresh();
      setNotice(
        reset
          ? "Staff password reset. Share the new password privately."
          : "Staff login created. Share the email and initial password privately. Staff can change their password after signing in.",
      );
      setReset(null);
      form.reset();
    } catch (e) {
      setError(message(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function toggle(account: Account) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await manageAccount({
        action: "set_active",
        user_id: account.user_id,
        active: !account.active,
      });
      await refresh();
      setNotice(
        account.active ? "Staff access disabled." : "Staff access enabled.",
      );
    } catch (e) {
      setError(message(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <div className="callout">
        Only administrators manage staff logins. Staff manage the business. Add
        members under Members using their name and phone number; members do not
        have logins.
      </div>
      {error && (
        <div className="alert" role="alert">
          {error}
          <button
            className="text-button"
            onClick={() =>
              void refresh()
                .then(() => setError(""))
                .catch((e) => setError(message(e)))
            }
          >
            Reload accounts
          </button>
        </div>
      )}
      {notice && (
        <div className="success" role="status">
          {notice}
        </div>
      )}
      <section className="panel">
        <div className="panel-heading">
          <h2>
            {reset ? `Reset password · ${reset.name}` : "Create a staff login"}
          </h2>
          {reset && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => setReset(null)}
            >
              Cancel
            </button>
          )}
        </div>
        <form
          className="account-form"
          onSubmit={submit}
          key={reset?.user_id ?? "create"}
        >
          {!reset && (
            <>
              <label className="field">
                Staff name
                <input name="name" required maxLength={120} />
              </label>
              <label className="field">
                Email address (login ID)
                <input
                  name="identifier"
                  type="email"
                  required
                  autoComplete="off"
                  maxLength={254}
                />
              </label>
            </>
          )}
          <label className="field">
            {reset ? "New password" : "Initial password"}
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
            />
          </label>
          <p className="fine">
            Staff sign in with email and password. No invitation is sent.
            Passwords are never shown in the account list.
          </p>
          <button className="primary" disabled={busy || loading}>
            {busy ? "Saving…" : reset ? "Reset password" : "Create staff login"}
          </button>
        </form>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Staff logins</h2>
        </div>
        {loading ? (
          <p className="empty" role="status">
            Loading accounts…
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Access</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => (
                  <tr key={account.user_id}>
                    <td>{account.name}</td>
                    <td>{account.identifier}</td>
                    <td>{account.active ? "Enabled" : "Disabled"}</td>
                    <td>
                      <div className="inline-actions">
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => {
                            setReset(account);
                            setError("");
                            setNotice("");
                          }}
                        >
                          Reset password
                        </button>
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => void toggle(account)}
                        >
                          {account.active ? "Disable" : "Enable"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!accounts.length && (
              <p className="empty">No staff logins created yet.</p>
            )}
          </div>
        )}
      </section>
    </>
  );
}
