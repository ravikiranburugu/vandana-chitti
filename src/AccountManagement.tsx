import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { listAccounts, manageAccount } from "./api";
import { checkPassword, normalizeEmail } from "./identity";
import type { Account } from "./identity";
import type { Member } from "./domain";
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Account operation failed. Please retry.";
export default function AccountManagement({ members }: { members: Member[] }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [role, setRole] = useState<"staff" | "member">("staff");
  const [memberId, setMemberId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reset, setReset] = useState<Account | null>(null);
  const [convert, setConvert] = useState<Account | null>(null);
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
  async function operate(payload: Record<string, unknown>) {
    await manageAccount(payload);
    await refresh();
  }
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
      if (!convert) checkPassword(password);
      if (convert) {
        await operate({
          action: "set_member_email",
          user_id: convert.user_id,
          identifier: normalizeEmail(String(data.get("identifier"))),
        });
        setConvert(null);
        setNotice(
          "Login email set. The member keeps their existing password, seats and payment history.",
        );
      } else if (reset) {
        await operate({
          action: "reset_password",
          user_id: reset.user_id,
          password,
        });
        setReset(null);
        setNotice(
          "Password reset. Share the new password privately with the account holder.",
        );
      } else {
        const identifier = normalizeEmail(String(data.get("identifier")));
        await operate({
          action: "create",
          role,
          member_id: role === "member" ? memberId : null,
          identifier,
          name:
            role === "member"
              ? members.find((m) => m.id === memberId)?.name
              : String(data.get("name")),
          password,
        });
        setNotice(
          "Login created. Share the login ID and initial password privately. The account holder can change their password after signing in.",
        );
      }
      form.reset();
      setMemberId("");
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
      await operate({
        action: "set_active",
        user_id: account.user_id,
        active: !account.active,
      });
      setNotice(
        account.active
          ? "Access disabled. Existing sessions can no longer read or change business data."
          : "Access enabled.",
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
        Only administrators can create accounts, reset passwords, or
        enable/disable access. Staff manage business records. Members can read
        only their own information.
      </div>
      {accounts.some((a) => a.login_type === "legacy_phone") && (
        <div className="callout">
          Some existing member accounts still need a login email. Use “Set login
          email” on each account before asking those members to sign in.
        </div>
      )}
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
            {convert
              ? `Set login email · ${convert.name}`
              : reset
                ? `Reset password · ${reset.name}`
                : "Create a login"}
          </h2>
          {(reset || convert) && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                setReset(null);
                setConvert(null);
              }}
            >
              Cancel
            </button>
          )}
        </div>
        <form
          className="account-form"
          onSubmit={submit}
          key={
            convert ? `email-${convert.user_id}` : (reset?.user_id ?? "create")
          }
        >
          {!reset && !convert && (
            <>
              <label className="field">
                Account type
                <select
                  value={role}
                  disabled={busy}
                  onChange={(e) => {
                    setRole(e.target.value as "staff" | "member");
                    setMemberId("");
                  }}
                >
                  <option value="staff">Staff · email login</option>
                  <option value="member">Member · email login</option>
                </select>
              </label>
              {role === "member" ? (
                <label className="field">
                  Member record
                  <select
                    required
                    value={memberId}
                    disabled={busy}
                    onChange={(e) => setMemberId(e.target.value)}
                  >
                    <option value="">Choose an existing member</option>
                    {members
                      .filter(
                        (m) => !accounts.some((a) => a.member_id === m.id),
                      )
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                  </select>
                </label>
              ) : (
                <label className="field">
                  Staff name
                  <input name="name" required maxLength={120} />
                </label>
              )}
              <label className="field">
                Email address (login ID)
                <input
                  name="identifier"
                  key={`${role}-${memberId}`}
                  type="email"
                  required
                  autoComplete="off"
                  maxLength={254}
                />
              </label>
            </>
          )}
          {convert && (
            <label className="field">
              Member login email
              <input
                name="identifier"
                type="email"
                required
                maxLength={254}
                autoComplete="off"
              />
            </label>
          )}
          {!convert && (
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
          )}
          <p className="fine">
            All accounts use email and password. Verify the email with the
            account holder before saving. No invitation is sent. Passwords are
            never stored in business tables or shown in the account list.
          </p>
          <button className="primary" disabled={busy || loading}>
            {busy
              ? "Saving…"
              : convert
                ? "Set login email"
                : reset
                  ? "Reset password"
                  : "Create login"}
          </button>
        </form>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Staff and member logins</h2>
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
                  <th>Login ID</th>
                  <th>Role</th>
                  <th>Access</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => (
                  <tr key={account.user_id}>
                    <td>{account.name}</td>
                    <td>
                      {account.identifier}
                      {account.login_type === "legacy_phone" && (
                        <small>Needs login email</small>
                      )}
                    </td>
                    <td>{account.role}</td>
                    <td>{account.active ? "Enabled" : "Disabled"}</td>
                    <td>
                      <div className="inline-actions">
                        {account.login_type === "legacy_phone" && (
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() => {
                              setConvert(account);
                              setReset(null);
                              setError("");
                              setNotice("");
                            }}
                          >
                            Set login email
                          </button>
                        )}
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => {
                            setReset(account);
                            setConvert(null);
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
              <p className="empty">No staff or member logins created yet.</p>
            )}
          </div>
        )}
      </section>
    </>
  );
}
