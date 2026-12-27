import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  Check,
  ChevronLeft,
  CircleHelp,
  Download,
  History,
  LayoutDashboard,
  Layers3,
  LogOut,
  Plus,
  Search,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { command, loadAccess, loadState, signIn, supabase } from "./api";
import type { Access } from "./identity";
import AccountManagement from "./AccountManagement";
import MemberPortal from "./MemberPortal";
import PasswordPanel from "./PasswordPanel";
import {
  arrears,
  cash,
  csv,
  due,
  emptyState,
  money,
  monthAt,
  monthLabel,
  paid,
  paise,
  today,
} from "./domain";
import type { Entry, Group, State } from "./domain";
import { demoState } from "./demo";
import PayoutReport from "./PayoutReport";

type View =
  | "dashboard"
  | "groups"
  | "members"
  | "reports"
  | "history"
  | "accounts"
  | "password";
type Modal =
  | "group"
  | "member"
  | "seat"
  | "entry"
  | "lift"
  | "schedule"
  | "reverse"
  | "activate"
  | "complete"
  | null;
const errorText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : typeof error === "object" && error && "message" in error
      ? String(error.message)
      : "The request failed. Please try again.";
function download(
  name: string,
  contents: string,
  type = "text/csv;charset=utf-8",
) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
const field = (data: FormData, name: string) => String(data.get(name) ?? "");
function Label({ name, children }: { name: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{name}</span>
      {children}
    </label>
  );
}
function Badge({
  children,
  green = false,
}: {
  children: ReactNode;
  green?: boolean;
}) {
  return <span className={`badge ${green ? "green" : ""}`}>{children}</span>;
}

export default function App() {
  const [state, setState] = useState<State>(emptyState);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const session = !!sessionId;
  const identity = useRef<string | null>(null);
  const authEpoch = useRef(0);
  const [access, setAccess] = useState<Access | null>(null);
  const [memberLogin, setMemberLogin] = useState(false);
  const [demo, setDemo] = useState(false);
  const [view, setView] = useState<View>("dashboard");
  const [selected, setSelected] = useState("");
  const [monthId, setMonthId] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [entryId, setEntryId] = useState("");
  const [count, setCount] = useState(20);
  const [sample, setSample] = useState(false);
  const [entryKind, setEntryKind] = useState<Entry["kind"]>("collection");
  const [recovering, setRecovering] = useState(false);
  const [receipted, setReceipted] = useState<Entry | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const receiptDialog = useRef<HTMLDialogElement>(null);
  const locked = useRef(false);
  const retry = useRef<{ signature: string; id: string } | null>(null);
  const refresh = useCallback(async () => {
    const epoch = authEpoch.current;
    setLoading(true);
    try {
      const [nextAccess, nextState] = await Promise.all([
        loadAccess(),
        loadState(),
      ]);
      if (epoch !== authEpoch.current) return;
      setAccess(nextAccess);
      setState(nextState);
      setError("");
    } catch (e) {
      if (epoch !== authEpoch.current) return;
      setError(errorText(e));
      setState(emptyState());
      setAccess(null);
    } finally {
      if (epoch === authEpoch.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, authSession) => {
      const nextIdentity = authSession?.user.id ?? null;
      if (nextIdentity !== identity.current) {
        identity.current = nextIdentity;
        authEpoch.current++;
        setState(emptyState());
        setAccess(null);
        setModal(null);
        setReceipted(null);
        setSelected("");
        setView("dashboard");
      }
      setSessionId(nextIdentity);
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      if (!authSession) {
        setState(emptyState());
        setAccess(null);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!sessionId || demo) return;
    const epoch = authEpoch.current;
    let cancelled = false;
    void Promise.all([loadAccess(), loadState()])
      .then(([nextAccess, data]) => {
        if (!cancelled && epoch === authEpoch.current) {
          setAccess(nextAccess);
          setState(data);
          setError("");
        }
      })
      .catch((e) => {
        if (!cancelled && epoch === authEpoch.current) {
          setError(errorText(e));
          setState(emptyState());
          setAccess(null);
        }
      })
      .finally(() => {
        if (!cancelled && epoch === authEpoch.current) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, demo]);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    if (receipted) receiptDialog.current?.showModal();
  }, [receipted]);
  const group = state.groups.find((g) => g.id === selected);
  const months = state.months.filter((m) => m.group_id === selected);
  const month = months.find((m) => m.id === monthId) ?? months[0];
  const seats = state.seats.filter((s) => s.group_id === selected);
  const memberName = (id: string) =>
    state.members.find((m) => m.id === id)?.name ?? "Unknown member";
  const seatName = (id: string | null) => {
    const s = state.seats.find((s) => s.id === id);
    return s ? `${memberName(s.member_id)} · Seat ${s.number}` : "—";
  };
  const currentDate = today();
  const overdue = arrears(state, currentDate);
  const totalCollected = state.entries
    .filter((e) => e.kind === "collection")
    .reduce((s, e) => s + e.amount, 0);
  const totalPayout = state.entries
    .filter((e) => e.kind === "payout")
    .reduce((s, e) => s + e.amount, 0);
  const monthPrefix = currentDate.slice(0, 7);
  const currentMonths = state.months.filter(
    (m) =>
      m.month.startsWith(monthPrefix) &&
      state.groups.find((g) => g.id === m.group_id)?.status === "active",
  );
  const expected = currentMonths.reduce(
    (total, m) =>
      total +
      state.seats
        .filter((s) => s.group_id === m.group_id)
        .reduce((sum, s) => sum + due(state, s, m), 0),
    0,
  );
  const currentCollected = state.entries
    .filter(
      (e) =>
        e.kind === "collection" &&
        currentMonths.some((m) => m.id === e.month_id),
    )
    .reduce((s, e) => s + e.amount, 0);
  function open(value: Modal) {
    setError("");
    setNotice("");
    setModal(value);
  }
  function selectGroup(g: Group) {
    setSelected(g.id);
    setMonthId("");
    setView("groups");
    setSearch("");
  }
  async function save(action: string, payload: Record<string, unknown>) {
    if (demo)
      throw new Error(
        "Sample preview is read-only. Connect Supabase to manage real records.",
      );
    const signature = JSON.stringify({ action, payload });
    if (retry.current?.signature !== signature)
      retry.current = { signature, id: crypto.randomUUID() };
    await command(action, payload, retry.current.id);
    retry.current = null;
    setModal(null);
    await refresh();
    setNotice("Saved successfully.");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    try {
      const base = { group_id: selected };
      if (modal === "member")
        await save("member", {
          name: field(data, "name"),
          phone: field(data, "phone"),
        });
      if (modal === "group") {
        const payouts = Array.from({ length: count }, (_, i) =>
          paise(field(data, `payout-${i}`)),
        );
        const before = paise(field(data, "before"));
        const after = paise(field(data, "after"));
        if (after < before)
          throw new Error(
            "After-lifting contribution must be at least the before-lifting amount.",
          );
        await save("group", {
          name: field(data, "name"),
          value: Number(field(data, "value")),
          count,
          start: `${field(data, "start")}-01`,
          before,
          after,
          payouts,
        });
      }
      if (modal === "seat")
        await save("seat", { ...base, member_id: field(data, "member_id") });
      if (modal === "lift")
        await save("lift", {
          ...base,
          month_id: month?.id,
          seat_id: field(data, "seat_id"),
        });
      if (modal === "schedule")
        await save("schedule", {
          ...base,
          month_id: month?.id,
          payout: paise(field(data, "payout")),
        });
      if (modal === "entry")
        await save("entry", {
          ...base,
          kind: entryKind,
          month_id: ["collection", "payout"].includes(entryKind)
            ? month?.id
            : null,
          seat_id: ["collection", "payout"].includes(entryKind)
            ? field(data, "seat_id")
            : null,
          amount: paise(field(data, "amount")),
          date: field(data, "date"),
          method: field(data, "method"),
          reference: field(data, "reference"),
          note: field(data, "note"),
        });
      if (modal === "reverse")
        await save("reverse", {
          ...base,
          entry_id: entryId,
          note: field(data, "note"),
        });
      if (modal === "activate" || modal === "complete") await save(modal, base);
    } catch (e) {
      setError(errorText(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    try {
      if (recovering) {
        const result = await supabase.auth.updateUser({
          password: field(data, "password"),
        });
        if (result.error) throw result.error;
      } else
        await signIn(
          field(data, "identifier"),
          field(data, "password"),
          memberLogin,
        );
      setRecovering(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError("");
    const { error } = await supabase.auth.resetPasswordForEmail(
      field(new FormData(event.currentTarget), "email"),
      { redirectTo: window.location.origin },
    );
    if (error) setError(error.message);
    else setNotice("If the account exists, a recovery email will be sent.");
    setBusy(false);
  }
  function exportEntries() {
    const entries =
      selected && view === "groups"
        ? state.entries.filter((e) => e.group_id === selected)
        : state.entries;
    download(
      "vandana-transactions.csv",
      csv([
        [
          "Receipt ID",
          "Group",
          "Kind",
          "Seat",
          "Instalment",
          "Amount INR",
          "Date",
          "Method",
          "Reference",
          "Note",
          "Reverses",
        ],
        ...entries.map((e) => [
          e.id,
          state.groups.find((g) => g.id === e.group_id)?.name ?? "",
          e.kind,
          seatName(e.seat_id),
          state.months.find((m) => m.id === e.month_id)?.month ?? "",
          e.amount / 100,
          e.date,
          e.method,
          e.reference,
          e.note,
          e.reverses ?? "",
        ]),
      ]),
    );
  }
  function transactions(entries: Entry[]) {
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date / reference</th>
              <th>Transaction</th>
              <th>Member / seat</th>
              <th>Amount</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {[...entries].reverse().map((e) => (
              <tr key={e.id}>
                <td>
                  {e.date}
                  <small>{e.reference || e.method}</small>
                </td>
                <td>
                  <span
                    className={`transaction-icon ${e.kind === "collection" || e.kind === "funding" ? "in" : "out"}`}
                  >
                    {e.kind === "collection" || e.kind === "funding" ? (
                      <ArrowDownLeft size={14} />
                    ) : (
                      <ArrowUpRight size={14} />
                    )}
                  </span>
                  {e.kind}
                  {e.reverses && <small>Reversal</small>}
                </td>
                <td>{seatName(e.seat_id)}</td>
                <td className="amount">{money(e.amount)}</td>
                <td>
                  <div className="inline-actions">
                    {e.kind === "collection" && !e.reverses && (
                      <button
                        className="text-button"
                        onClick={() => setReceipted(e)}
                      >
                        Receipt
                      </button>
                    )}
                    {!e.reverses &&
                      !state.entries.some((r) => r.reverses === e.id) && (
                        <button
                          className="text-button"
                          disabled={
                            demo ||
                            state.groups.find((g) => g.id === e.group_id)
                              ?.status !== "active"
                          }
                          onClick={() => {
                            setSelected(e.group_id);
                            setEntryId(e.id);
                            open("reverse");
                          }}
                        >
                          Reverse
                        </button>
                      )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!entries.length && <Empty text="No transactions recorded yet." />}
      </div>
    );
  }
  if ((!session && !demo) || recovering)
    return (
      <div className="login-shell">
        <div className="login-story">
          <div className="brand">
            <span className="brand-mark">V</span>
            <div>
              Vandana<span>CHITTI MANAGEMENT</span>
            </div>
          </div>
          <div>
            <p className="eyebrow">A CLEARER WAY TO MANAGE</p>
            <h1>
              Your chits.
              <br />
              Every rupee.
              <br />
              <em>In one place.</em>
            </h1>
            <p>
              Keep your members, collections and payouts connected—with a clear
              history behind every transaction.
            </p>
          </div>
          <small>Built for the business you know best.</small>
        </div>
        <main className="login-main">
          <div className="login-card">
            <ShieldCheck size={30} />
            <h2>{recovering ? "Set a new password" : "Welcome back"}</h2>
            <p className="muted">
              {recovering
                ? "Choose a strong password for your account."
                : memberLogin
                  ? "Sign in with your phone number and password."
                  : "Admin and staff: sign in with your email and password."}
            </p>
            {!supabase && (
              <div className="callout">
                Setup required: connect your Supabase project to enable secure
                admin login. You can explore the read-only sample below.
              </div>
            )}
            {error && (
              <div role="alert" className="alert">
                {error}
              </div>
            )}
            {notice && (
              <div role="status" className="callout">
                {notice}
              </div>
            )}
            {!recovering && (
              <div
                className="login-options"
                role="group"
                aria-label="Login type"
              >
                <button
                  type="button"
                  className={!memberLogin ? "primary" : "secondary"}
                  onClick={() => {
                    setMemberLogin(false);
                    setError("");
                  }}
                >
                  Admin / staff
                </button>
                <button
                  type="button"
                  className={memberLogin ? "primary" : "secondary"}
                  onClick={() => {
                    setMemberLogin(true);
                    setError("");
                  }}
                >
                  Member
                </button>
              </div>
            )}
            <form onSubmit={authenticate}>
              {!recovering && (
                <Label name={memberLogin ? "Phone number" : "Email address"}>
                  <input
                    type={memberLogin ? "tel" : "email"}
                    name="identifier"
                    autoComplete="username"
                    required
                    placeholder={
                      memberLogin ? "+91 phone number" : "you@example.com"
                    }
                  />
                </Label>
              )}
              <Label name="Password">
                <input
                  type="password"
                  name="password"
                  minLength={recovering ? 12 : 1}
                  autoComplete={
                    recovering ? "new-password" : "current-password"
                  }
                  required
                />
              </Label>
              <button className="primary full" disabled={busy || !supabase}>
                {busy
                  ? "Please wait…"
                  : recovering
                    ? "Update password"
                    : "Sign in securely"}
                <ArrowRight size={16} />
              </button>
            </form>
            {!recovering && (
              <>
                {memberLogin ? (
                  <p className="fine">
                    Forgot your password? Contact the administrator for a
                    password reset. SMS recovery is not used.
                  </p>
                ) : (
                  <details>
                    <summary>Forgot password?</summary>
                    <form onSubmit={resetPassword}>
                      <Label name="Recovery email">
                        <input type="email" name="email" required />
                      </Label>
                      <button
                        className="secondary full"
                        disabled={busy || !supabase}
                      >
                        Send recovery email
                      </button>
                    </form>
                  </details>
                )}
                <div className="divider">OR EXPLORE FIRST</div>
                <button
                  className="secondary full"
                  onClick={() => {
                    setDemo(true);
                    setState(demoState());
                    setError("");
                    setNotice("");
                  }}
                >
                  View sample workspace <ArrowRight size={16} />
                </button>
                <p className="fine">
                  Accounts are created by the administrator. No public
                  registration.
                </p>
              </>
            )}
          </div>
        </main>
      </div>
    );

  async function logout() {
    authEpoch.current++;
    identity.current = null;
    setSessionId(null);
    setAccess(null);
    setState(emptyState());
    setSelected("");
    setView("dashboard");
    setError("");
    setModal(null);
    setReceipted(null);
    setNotice("");
    if (supabase) await supabase.auth.signOut();
  }
  if (session && !demo && !access)
    return (
      <main className="content">
        <h1>Checking account access</h1>
        {error ? (
          <div className="alert" role="alert">
            {error}
          </div>
        ) : (
          <p role="status">Loading your workspace…</p>
        )}
        <div className="heading-actions">
          <button className="secondary" onClick={() => void refresh()}>
            Retry
          </button>
          <button className="secondary" onClick={() => void logout()}>
            Sign out
          </button>
        </div>
      </main>
    );
  if (access?.role === "member" && !demo)
    return (
      <MemberPortal
        state={state}
        error={error}
        onLogout={() => void logout()}
        onRefresh={() => void refresh()}
      />
    );
  const isAdmin = demo || access?.role === "admin";
  const titles: Record<View, string> = {
    dashboard: "Business overview",
    groups: group ? group.name : "Your chit groups",
    members: "Your members",
    reports: "Reports & reconciliation",
    history: "Activity history",
    accounts: "User management",
    password: "Account security",
  };
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">V</span>
          <div>
            Vandana<span>CHITTI MANAGEMENT</span>
          </div>
        </div>
        <p className="nav-label">WORKSPACE</p>
        <nav>
          {(
            [
              { id: "dashboard", label: "Overview", icon: LayoutDashboard },
              { id: "groups", label: "Chit groups", icon: Layers3 },
              { id: "members", label: "Members", icon: Users },
              { id: "reports", label: "Reports", icon: Wallet },
              { id: "history", label: "Activity history", icon: History },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              className={view === item.id ? "nav-item active" : "nav-item"}
              onClick={() => {
                setView(item.id);
                setSelected("");
                setSearch("");
              }}
            >
              <item.icon size={18} />
              {item.label}
              {item.id === "groups" && (
                <span className="nav-count">{state.groups.length}</span>
              )}
            </button>
          ))}
        </nav>
        <button
          className={view === "password" ? "nav-item active" : "nav-item"}
          disabled={demo}
          onClick={() => setView("password")}
        >
          <ShieldCheck size={18} />
          Change password
        </button>
        {isAdmin && (
          <button
            className={view === "accounts" ? "nav-item active" : "nav-item"}
            disabled={demo}
            onClick={() => setView("accounts")}
          >
            <Users size={18} />
            User management
          </button>
        )}
        <div className="sidebar-bottom">
          <div className="help-box">
            <ShieldCheck size={20} />
            <strong>Every entry has a history</strong>
            <p>
              Corrections are recorded as reversals, preserving your original
              records.
            </p>
          </div>
          <button
            className="nav-item"
            onClick={async () => {
              setDemo(false);
              await logout();
            }}
          >
            <LogOut size={17} />
            {demo ? "Exit sample" : "Sign out"}
          </button>
          <div className="profile">
            <span className="avatar">VA</span>
            <div>
              Vandana workspace
              <small>
                {demo
                  ? "Sample workspace"
                  : isAdmin
                    ? "Administrator"
                    : "Staff"}
              </small>
            </div>
            <span className="online-dot" />
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <span>
            Workspace <span className="slash">/</span>{" "}
            <strong>
              {view === "dashboard"
                ? "Overview"
                : view === "groups"
                  ? "Chit groups"
                  : titles[view]}
            </strong>
          </span>
          <span className="topbar-date">
            {new Date(`${currentDate}T12:00:00+05:30`).toLocaleDateString(
              "en-IN",
              {
                day: "numeric",
                month: "short",
                year: "numeric",
                timeZone: "Asia/Kolkata",
              },
            )}
            <span className="admin-chip">
              <ShieldCheck size={13} />
              {isAdmin ? "Admin" : "Staff"}
            </span>
          </span>
        </header>
        {demo && (
          <div className="demo-banner">
            <CircleHelp size={15} />
            <span>
              Sample workspace · Read-only · No real member information or
              payments
            </span>
            <button
              onClick={() => {
                setDemo(false);
                setState(emptyState());
                setSelected("");
              }}
            >
              Connect your business <ArrowRight size={13} />
            </button>
          </div>
        )}
        <main className="content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">VANDANA CHITTI</p>
              <h1>{titles[view]}</h1>
              <p className="muted">
                {view === "dashboard"
                  ? "A clear picture of your collections, members and commitments."
                  : view === "groups"
                    ? "Manage every seat, instalment and payout with confidence."
                    : view === "members"
                      ? "One member, multiple seats. One connected history."
                      : "Trace your records from the first collection to the final payout."}
              </p>
            </div>
            <div className="heading-actions">
              {view === "accounts" || view === "password" ? null : (
                <>
                  {view === "dashboard" || view === "groups" ? (
                    <button
                      className="primary"
                      disabled={demo}
                      onClick={() => {
                        setCount(20);
                        setSample(false);
                        open("group");
                      }}
                    >
                      <Plus size={17} />
                      New chit group
                    </button>
                  ) : view === "members" ? (
                    <button
                      className="primary"
                      disabled={demo}
                      onClick={() => open("member")}
                    >
                      <Plus size={17} />
                      Add member
                    </button>
                  ) : (
                    <button className="secondary" onClick={exportEntries}>
                      <Download size={16} />
                      Export transactions
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
          {!modal && error && (
            <div role="alert" className="alert">
              {error}
              <button className="text-button" onClick={() => void refresh()}>
                Retry loading
              </button>
            </div>
          )}
          {notice && (
            <div role="status" className="success">
              {notice}
            </div>
          )}
          {loading && <p role="status">Loading your workspace…</p>}
          {view === "accounts" && isAdmin && (
            <AccountManagement members={state.members} />
          )}
          {view === "password" && !demo && <PasswordPanel />}
          {view === "dashboard" && (
            <>
              <div className="stat-grid">
                <Stat
                  label="Total collections"
                  value={money(totalCollected)}
                  sub="Actual member payments"
                  icon={<ArrowDownLeft size={19} />}
                />
                <Stat
                  label="Total payouts"
                  value={money(totalPayout)}
                  sub="Actual payments to recipients"
                  icon={<ArrowUpRight size={19} />}
                />
                <Stat
                  label="Cash balance"
                  value={money(cash(state.entries))}
                  sub="Collections + funding − payouts − expenses"
                  icon={<Wallet size={19} />}
                />
                <Stat
                  label="Overdue collections"
                  value={money(overdue.reduce((s, x) => s + x.amount, 0))}
                  sub={`${overdue.length} unpaid seat instalments`}
                  icon={<History size={19} />}
                  warning
                />
              </div>
              <div className="overview-grid">
                <section className="panel collection-panel">
                  <div className="panel-heading">
                    <div>
                      <p className="eyebrow">THIS MONTH</p>
                      <h2>Collection progress</h2>
                    </div>
                    <Badge>{monthLabel(`${monthPrefix}-01`)}</Badge>
                  </div>
                  <div className="collection-total">
                    {money(currentCollected)} <span>/ {money(expected)}</span>
                  </div>
                  <div className="progress-track">
                    <progress
                      aria-label="Monthly collection progress"
                      max={expected || 1}
                      value={currentCollected}
                    />
                  </div>
                  <div className="progress-caption">
                    <span>
                      <i className="dot" />
                      Received
                    </span>
                    <strong>
                      {expected
                        ? Math.round((currentCollected / expected) * 100)
                        : 0}
                      % collected
                    </strong>
                  </div>
                  <div className="collection-footer">
                    <span>
                      Collection window <strong>5th – 10th</strong>
                    </span>
                    <span>
                      Scheduled payout <strong>10th of each month</strong>
                    </span>
                  </div>
                </section>
                <section className="schedule-card">
                  <span className="schedule-icon">
                    <Layers3 size={24} />
                  </span>
                  <p className="eyebrow">GROWING TOGETHER</p>
                  <h2>
                    {state.groups.filter((g) => g.status === "active").length}{" "}
                    active chit{" "}
                    {state.groups.filter((g) => g.status === "active")
                      .length === 1
                      ? "group"
                      : "groups"}
                  </h2>
                  <p>
                    {state.seats.length} seats across your business.
                    <br />
                    Stay on top of every monthly commitment.
                  </p>
                  <button
                    onClick={() => {
                      setView("groups");
                      setSelected("");
                    }}
                  >
                    Manage chit groups <ArrowRight size={16} />
                  </button>
                </section>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Chit groups</h2>
                    <p className="muted">Your groups at a glance</p>
                  </div>
                  <button
                    className="text-button"
                    onClick={() => {
                      setView("groups");
                      setSelected("");
                    }}
                  >
                    View all groups <ArrowRight size={15} />
                  </button>
                </div>
                {groupTable(state.groups, selectGroup, state)}
              </section>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Recent transactions</h2>
                    <p className="muted">Actual money received and paid</p>
                  </div>
                  <button
                    className="text-button"
                    onClick={() => setView("reports")}
                  >
                    View ledger <ArrowRight size={15} />
                  </button>
                </div>
                {transactions(state.entries.slice(-5))}
              </section>
            </>
          )}
          {view === "groups" && !group && (
            <section className="panel">
              <div className="panel-heading">
                <h2>
                  All groups{" "}
                  <span className="count">{state.groups.length}</span>
                </h2>
                <SearchBox value={search} onChange={setSearch} />
              </div>
              {groupTable(
                state.groups.filter((g) =>
                  g.name.toLowerCase().includes(search.toLowerCase()),
                ),
                selectGroup,
                state,
              )}
            </section>
          )}
          {view === "groups" && group && (
            <>
              <button
                className="text-button back"
                onClick={() => setSelected("")}
              >
                <ChevronLeft size={16} />
                All chit groups
              </button>
              <div className="group-summary">
                <div>
                  <Badge green={group.status === "active"}>
                    {group.status}
                  </Badge>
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
                      disabled={demo || seats.length !== group.count}
                      onClick={() => open("activate")}
                    >
                      <Check size={16} />
                      Review & activate
                    </button>
                  )}
                  {group.status === "active" && (
                    <button
                      className="secondary"
                      disabled={demo}
                      onClick={() => open("complete")}
                    >
                      Complete group
                    </button>
                  )}
                  <button className="secondary" onClick={exportEntries}>
                    <Download size={15} />
                    Export ledger
                  </button>
                </div>
              </div>
              <div className="stat-grid">
                <Stat
                  label="Before lifting / seat"
                  value={money(group.before)}
                  sub="Monthly contribution"
                />
                <Stat
                  label="From lifting month / seat"
                  value={money(group.after)}
                  sub="Higher rate includes lifting month"
                />
                <Stat
                  label="Group cash balance"
                  value={money(
                    cash(state.entries.filter((e) => e.group_id === group.id)),
                  )}
                  sub="Net actual cash movement"
                />
                <Stat
                  label="Seats filled"
                  value={`${seats.length} / ${group.count}`}
                  sub="One person may hold multiple seats"
                />
              </div>
              <div className="detail-grid">
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Monthly schedule</h2>
                      <p className="muted">
                        Select a month to manage collections
                      </p>
                    </div>
                  </div>
                  <div className="month-list">
                    {months.map((m) => {
                      const l = state.lifts.find((l) => l.month_id === m.id);
                      return (
                        <button
                          key={m.id}
                          className={
                            m.id === month?.id
                              ? "month-row selected"
                              : "month-row"
                          }
                          onClick={() => setMonthId(m.id)}
                        >
                          <span className="month-number">
                            {String(m.number).padStart(2, "0")}
                          </span>
                          <span>
                            <strong>{monthLabel(m.month)}</strong>
                            <small>
                              {l
                                ? seatName(l.seat_id)
                                : "Recipient not selected"}
                            </small>
                          </span>
                          <span className="month-payout">
                            {money(m.payout)}
                            <ArrowRight size={13} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
                <div>
                  {month && (
                    <>
                      <section className="panel">
                        <div className="panel-heading">
                          <div>
                            <p className="eyebrow">INSTALMENT {month.number}</p>
                            <h2>{monthLabel(month.month)}</h2>
                          </div>
                          <button
                            className="text-button"
                            disabled={
                              demo ||
                              group.status === "completed" ||
                              state.lifts.some(
                                (l) => l.month_id === month.id,
                              ) ||
                              state.entries.some((e) => e.month_id === month.id)
                            }
                            onClick={() => open("schedule")}
                          >
                            Edit payout
                          </button>
                        </div>
                        <div className="month-detail">
                          <div>
                            <span className="muted">
                              Scheduled payout · 10th
                            </span>
                            <h2>{money(month.payout)}</h2>
                          </div>
                          <div>
                            <span className="muted">Lifted by</span>
                            <strong>
                              {seatName(
                                state.lifts.find((l) => l.month_id === month.id)
                                  ?.seat_id ?? null,
                              )}
                            </strong>
                          </div>
                          <p className="fine">
                            Collections due 5th–10th. Selecting a recipient
                            changes their contribution from this month; it does
                            not record a payout.
                          </p>
                          <div className="heading-actions">
                            <button
                              className="secondary"
                              disabled={
                                demo ||
                                group.status !== "active" ||
                                state.lifts.some((l) => l.month_id === month.id)
                              }
                              onClick={() => open("lift")}
                            >
                              Select recipient
                            </button>
                            <button
                              className="primary"
                              disabled={demo || group.status !== "active"}
                              onClick={() => {
                                setEntryKind("collection");
                                open("entry");
                              }}
                            >
                              <Plus size={16} />
                              Record transaction
                            </button>
                          </div>
                        </div>
                      </section>
                      <section className="panel">
                        <div className="panel-heading">
                          <h2>Seat collections</h2>
                          <button
                            className="text-button"
                            disabled={
                              demo ||
                              group.status !== "draft" ||
                              seats.length >= group.count
                            }
                            onClick={() => open("seat")}
                          >
                            <Plus size={15} />
                            Add seat
                          </button>
                        </div>
                        <div className="table-wrap">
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
                              {seats.map((s) => (
                                <tr key={s.id}>
                                  <td>
                                    {memberName(s.member_id)}
                                    <small>Seat {s.number}</small>
                                  </td>
                                  <td>{money(due(state, s, month))}</td>
                                  <td>{money(paid(state, s.id, month.id))}</td>
                                  <td className="amount">
                                    {money(
                                      Math.max(
                                        0,
                                        due(state, s, month) -
                                          paid(state, s.id, month.id),
                                      ),
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {!seats.length && (
                            <Empty text="Add members to fill this group's seats." />
                          )}
                        </div>
                      </section>
                    </>
                  )}
                  {group.status === "draft" && seats.length > 0 && (
                    <section className="panel">
                      <div className="panel-heading">
                        <h2>Draft membership</h2>
                      </div>
                      <div className="member-chips">
                        {seats.map((s) => (
                          <div key={s.id}>
                            <span>{seatName(s.id)}</span>
                            <button
                              className="text-button"
                              disabled={demo || busy}
                              onClick={async () => {
                                if (locked.current) return;
                                locked.current = true;
                                setBusy(true);
                                try {
                                  await save("remove_seat", {
                                    group_id: group.id,
                                    seat_id: s.id,
                                  });
                                } catch (e) {
                                  setError(errorText(e));
                                } finally {
                                  locked.current = false;
                                  setBusy(false);
                                }
                              }}
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <h2>Group transaction history</h2>
                </div>
                {transactions(
                  state.entries.filter((e) => e.group_id === group.id),
                )}
              </section>
            </>
          )}
          {view === "members" && (
            <section className="panel">
              <div className="panel-heading">
                <h2>
                  Member directory{" "}
                  <span className="count">{state.members.length}</span>
                </h2>
                <SearchBox value={search} onChange={setSearch} />
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Phone</th>
                      <th>Seats</th>
                      <th>Collections received</th>
                      <th>Overdue balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.members
                      .filter((m) =>
                        `${m.name} ${m.phone}`
                          .toLowerCase()
                          .includes(search.toLowerCase()),
                      )
                      .map((m) => {
                        const ss = state.seats.filter(
                          (s) => s.member_id === m.id,
                        );
                        return (
                          <tr key={m.id}>
                            <td>
                              <div className="member-cell">
                                <span className="avatar">
                                  {m.name.slice(0, 2).toUpperCase()}
                                </span>
                                <strong>{m.name}</strong>
                              </div>
                            </td>
                            <td>{m.phone || "—"}</td>
                            <td>{ss.length}</td>
                            <td>
                              {money(
                                state.entries
                                  .filter(
                                    (e) =>
                                      e.kind === "collection" &&
                                      ss.some((s) => s.id === e.seat_id),
                                  )
                                  .reduce((s, e) => s + e.amount, 0),
                              )}
                            </td>
                            <td>
                              {money(
                                overdue
                                  .filter((x) => x.seat.member_id === m.id)
                                  .reduce((s, x) => s + x.amount, 0),
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
                {!state.members.length && (
                  <Empty text="Add your first member to get started." />
                )}
              </div>
            </section>
          )}
          {view === "reports" && (
            <>
              <div className="stat-grid">
                <Stat
                  label="Collections"
                  value={money(totalCollected)}
                  sub="Net of reversals"
                />
                <Stat
                  label="Payouts"
                  value={money(totalPayout)}
                  sub="Net of reversals"
                />
                <Stat
                  label="Expenses"
                  value={money(
                    state.entries
                      .filter((e) => e.kind === "expense")
                      .reduce((s, e) => s + e.amount, 0),
                  )}
                  sub="Actual operating expenses"
                />
                <Stat
                  label="Cash balance"
                  value={money(cash(state.entries))}
                  sub="Includes opening funds and funding"
                />
              </div>
              <div className="callout">
                <CircleHelp size={18} />
                <span>
                  Cash balance is actual inflow minus outflow. A positive
                  balance is not automatically profit; future payouts and member
                  obligations remain separate.
                </span>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <h2>Overdue instalments</h2>
                  <button
                    className="text-button"
                    onClick={() =>
                      download(
                        "vandana-arrears.csv",
                        csv([
                          [
                            "Member",
                            "Seat",
                            "Group",
                            "Month",
                            "Due INR",
                            "Received INR",
                            "Balance INR",
                          ],
                          ...overdue.map((x) => [
                            memberName(x.seat.member_id),
                            x.seat.number,
                            state.groups.find((g) => g.id === x.seat.group_id)
                              ?.name ?? "",
                            x.month.month,
                            due(state, x.seat, x.month) / 100,
                            paid(state, x.seat.id, x.month.id) / 100,
                            x.amount / 100,
                          ]),
                        ]),
                      )
                    }
                  >
                    <Download size={15} />
                    Export arrears
                  </button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Member / seat</th>
                        <th>Group</th>
                        <th>Instalment</th>
                        <th>Remaining due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overdue.map((x) => (
                        <tr key={`${x.seat.id}-${x.month.id}`}>
                          <td>{seatName(x.seat.id)}</td>
                          <td>
                            {
                              state.groups.find((g) => g.id === x.seat.group_id)
                                ?.name
                            }
                          </td>
                          <td>{monthLabel(x.month.month)}</td>
                          <td>{money(x.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!overdue.length && (
                    <Empty text="No overdue instalments as of today." />
                  )}
                </div>
              </section>
              <PayoutReport state={state} />
              <section className="panel">
                <div className="panel-heading">
                  <h2>Member ledger</h2>
                  <label className="search">
                    <Search size={15} />
                    <select
                      aria-label="Filter member ledger"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    >
                      <option value="">All members and entries</option>
                      {state.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {transactions(
                  state.entries.filter(
                    (e) =>
                      !search ||
                      state.seats.some(
                        (s) => s.id === e.seat_id && s.member_id === search,
                      ),
                  ),
                )}
              </section>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Data export</h2>
                    <p className="muted">
                      Download all records for safekeeping. Exports contain
                      private financial information.
                    </p>
                  </div>
                  <button
                    className="secondary"
                    onClick={() =>
                      download(
                        `vandana-records-${currentDate}.json`,
                        JSON.stringify(state, null, 2),
                        "application/json",
                      )
                    }
                  >
                    <Download size={15} />
                    Export all records
                  </button>
                </div>
              </section>
            </>
          )}
          {view === "history" && (
            <section className="panel">
              <div className="panel-heading">
                <h2>Audit trail</h2>
                <span className="muted">Recorded by the database</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Action</th>
                      <th>Administrator</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.audit.map((a) => (
                      <tr key={a.id}>
                        <td>
                          {new Date(a.created_at).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                          })}
                        </td>
                        <td>{a.action}</td>
                        <td className="mono">{a.actor}</td>
                        <td>
                          <details>
                            <summary>View changes</summary>
                            <pre>{JSON.stringify(a.details, null, 2)}</pre>
                          </details>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!state.audit.length && (
                  <Empty text="Changes to your business records will appear here." />
                )}
              </div>
            </section>
          )}
          <footer className="page-footer">
            <span>
              Vandana Chitti <span className="slash">/</span> A little clarity,
              every month.
            </span>
            <span>
              <ShieldCheck size={13} />
              Amounts in INR · Dates in IST
            </span>
          </footer>
        </main>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="entry-dialog-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else setModal(null);
        }}
        onClose={() => {
          if (!busy) setModal(null);
        }}
      >
        <div className="modal-heading">
          <div>
            <p className="eyebrow">VANDANA CHITTI</p>
            <h2 id="entry-dialog-title">
              {modal === "group"
                ? "Create a chit group"
                : modal === "member"
                  ? "Add a member"
                  : modal === "seat"
                    ? "Assign a seat"
                    : modal === "lift"
                      ? "Select monthly recipient"
                      : modal === "schedule"
                        ? "Edit scheduled payout"
                        : modal === "reverse"
                          ? "Reverse a transaction"
                          : modal === "activate"
                            ? "Activate this group?"
                            : modal === "complete"
                              ? "Complete this group?"
                              : "Record a transaction"}
            </h2>
          </div>
          <button
            aria-label="Close dialog"
            className="close"
            disabled={busy}
            onClick={() => setModal(null)}
          >
            ×
          </button>
        </div>
        {error && (
          <div role="alert" className="alert">
            {error}
          </div>
        )}
        <form onSubmit={submit}>
          {modal === "member" && (
            <>
              <Label name="Full name">
                <input
                  name="name"
                  required
                  maxLength={120}
                  autoComplete="name"
                />
              </Label>
              <Label name="Phone (optional)">
                <input
                  name="phone"
                  type="tel"
                  maxLength={30}
                  autoComplete="tel"
                />
              </Label>
            </>
          )}
          {modal === "group" && (
            <>
              <Label name="Group name">
                <input
                  name="name"
                  required
                  maxLength={120}
                  placeholder="e.g. Vandana · February 2027"
                />
              </Label>
              <div className="form-grid">
                <Label name="Chit value">
                  <select
                    name="value"
                    key={sample ? "sample" : "custom"}
                    defaultValue="10000000"
                  >
                    <option value="10000000">₹1,00,000</option>
                    <option value="20000000" disabled={sample}>
                      ₹2,00,000
                    </option>
                    <option value="50000000" disabled={sample}>
                      ₹5,00,000
                    </option>
                  </select>
                </Label>
                <Label name="Number of seats / months">
                  <select
                    name="count"
                    value={count}
                    disabled={sample}
                    onChange={(e) => setCount(Number(e.target.value))}
                  >
                    {[10, 20, 30].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Label>
                <Label name="Start month">
                  <input
                    type="month"
                    name="start"
                    min="2000-01"
                    max="2100-12"
                    required
                    defaultValue={sample ? "2027-02" : undefined}
                    key={String(sample)}
                  />
                </Label>
                <div className="field">
                  <span>Schedule setup</span>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setSample(!sample);
                      setCount(20);
                    }}
                  >
                    {sample ? "Clear sample preset" : "Use ₹1 lakh sample"}
                  </button>
                </div>
                <Label name="Before-lifting monthly amount (₹)">
                  <input
                    name="before"
                    inputMode="decimal"
                    required
                    defaultValue={sample ? "5000" : ""}
                    key={`before-${sample}`}
                  />
                </Label>
                <Label name="From lifting month amount (₹)">
                  <input
                    name="after"
                    inputMode="decimal"
                    required
                    defaultValue={sample ? "6000" : ""}
                    key={`after-${sample}`}
                  />
                </Label>
              </div>
              <p className="fine">
                Enter each month's payout. Values are not inferred from chit
                value or seat count. Drafts can be reviewed before activation.
              </p>
              <div className="payout-inputs">
                {Array.from({ length: count }, (_, i) => (
                  <Label
                    key={`${sample}-${i}`}
                    name={`Month ${i + 1} payout (₹)`}
                  >
                    <input
                      name={`payout-${i}`}
                      inputMode="decimal"
                      required
                      defaultValue={sample ? String(95000 + i * 1000) : ""}
                    />
                  </Label>
                ))}
              </div>
            </>
          )}
          {modal === "seat" && (
            <>
              <p className="muted">
                A member can hold more than one seat. Membership is locked when
                the group activates.
              </p>
              <Label name="Member">
                <select name="member_id" required>
                  <option value="">Choose a member</option>
                  {state.members.map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name} {m.phone && `· ${m.phone}`}
                    </option>
                  ))}
                </select>
              </Label>
              {!state.members.length && (
                <p>Add a member from the Members page first.</p>
              )}
            </>
          )}
          {modal === "lift" && (
            <>
              <div className="callout">
                {month && monthLabel(month.month)} ·{" "}
                {month && money(month.payout)}. Recipient selection is permanent
                in this release. Verify carefully before saving.
              </div>
              <Label name="Eligible seat">
                <select name="seat_id" required>
                  <option value="">Choose a seat</option>
                  {seats
                    .filter((s) => !state.lifts.some((l) => l.seat_id === s.id))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {seatName(s.id)}
                      </option>
                    ))}
                </select>
              </Label>
              <p className="fine">
                This seat owes {group && money(group.after)} from this month.
                Previously recorded partial collections are retained.
              </p>
            </>
          )}
          {modal === "schedule" && (
            <Label name="Scheduled payout (₹)">
              <input
                name="payout"
                inputMode="decimal"
                required
                defaultValue={month ? month.payout / 100 : ""}
              />
            </Label>
          )}
          {modal === "entry" && (
            <>
              <Label name="Transaction type">
                <select
                  value={entryKind}
                  onChange={(e) =>
                    setEntryKind(e.target.value as Entry["kind"])
                  }
                >
                  <option value="collection">Member collection</option>
                  <option value="payout">Chit payout</option>
                  <option value="expense">Expense / commission paid</option>
                  <option value="funding">
                    Opening funds / additional funding
                  </option>
                </select>
              </Label>
              {["collection", "payout"].includes(entryKind) && (
                <>
                  <p className="callout">
                    Instalment: {month && monthLabel(month.month)}.{" "}
                    {entryKind === "payout"
                      ? "Only the selected recipient is eligible."
                      : "Partial payments are supported. Select the seat being paid for."}
                  </p>
                  <Label name="Member seat">
                    <select name="seat_id" required>
                      <option value="">Choose a seat</option>
                      {seats
                        .filter(
                          (s) =>
                            entryKind !== "payout" ||
                            state.lifts.some(
                              (l) =>
                                l.month_id === month?.id && l.seat_id === s.id,
                            ),
                        )
                        .map((s) => (
                          <option value={s.id} key={s.id}>
                            {seatName(s.id)}
                            {entryKind === "collection" && month
                              ? ` · remaining ${money(Math.max(0, due(state, s, month) - paid(state, s.id, month.id)))}`
                              : ""}
                          </option>
                        ))}
                    </select>
                  </Label>
                </>
              )}
              <div className="form-grid">
                <Label name="Amount received / paid (₹)">
                  <input name="amount" inputMode="decimal" required />
                </Label>
                <Label name="Actual payment date">
                  <input
                    name="date"
                    type="date"
                    required
                    defaultValue={currentDate}
                    max={currentDate}
                  />
                </Label>
                <Label name="Payment method">
                  <select name="method">
                    <option>Cash</option>
                    <option>UPI</option>
                    <option>Bank</option>
                  </select>
                </Label>
                <Label name="Reference (optional)">
                  <input name="reference" maxLength={200} />
                </Label>
              </div>
              <Label name="Note / expense description">
                <textarea
                  name="note"
                  required={["funding", "expense"].includes(entryKind)}
                  maxLength={500}
                />
              </Label>
              <p className="fine">
                This records an actual transaction. UPI/bank payments are
                entered manually and are not verified with your bank.
              </p>
            </>
          )}
          {modal === "reverse" && (
            <>
              <p>
                A reversal preserves the original transaction and posts an
                equal, opposite entry dated today. Enter a replacement
                transaction separately if needed.
              </p>
              <Label name="Reason for correction">
                <textarea name="note" required maxLength={500} />
              </Label>
            </>
          )}
          {modal === "activate" && (
            <>
              <div className="callout">
                {group?.name} · {seats.length} filled seats · {group?.count}{" "}
                monthly payouts.
              </div>
              <p>
                Confirm membership, contribution amounts, and every payout
                before activation. Membership and contribution rules are then
                locked.
              </p>
            </>
          )}
          {modal === "complete" && (
            <p>
              The database will verify that every seat has lifted and all
              contributions and scheduled payouts are settled. Completed groups
              are read-only.
            </p>
          )}
          <div className="modal-footer">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setModal(null)}
            >
              Cancel
            </button>
            <button className="primary" disabled={busy || demo}>
              {busy
                ? "Saving…"
                : modal === "activate"
                  ? "Activate group"
                  : modal === "complete"
                    ? "Complete group"
                    : "Save record"}
            </button>
          </div>
        </form>
      </dialog>
      {receipted && (
        <dialog
          className="receipt-dialog"
          ref={receiptDialog}
          aria-label="Payment receipt"
          onCancel={() => setReceipted(null)}
        >
          <article className="receipt">
            <div className="receipt-actions">
              <button className="secondary" onClick={() => window.print()}>
                Print / save PDF
              </button>
              <button className="secondary" onClick={() => setReceipted(null)}>
                Close
              </button>
            </div>
            <p className="eyebrow">VANDANA CHITTI</p>
            <h1>Payment receipt</h1>
            <p className="mono">{receipted.id}</p>
            <hr />
            <dl>
              <dt>Member / seat</dt>
              <dd>{seatName(receipted.seat_id)}</dd>
              <dt>Group</dt>
              <dd>
                {state.groups.find((g) => g.id === receipted.group_id)?.name}
              </dd>
              <dt>Instalment</dt>
              <dd>
                {state.months.find((m) => m.id === receipted.month_id)?.month}
              </dd>
              <dt>Payment date</dt>
              <dd>{receipted.date}</dd>
              <dt>Amount</dt>
              <dd>{money(receipted.amount)}</dd>
              <dt>Method / reference</dt>
              <dd>
                {receipted.method} · {receipted.reference || "—"}
              </dd>
            </dl>
            {state.entries.some((e) => e.reverses === receipted.id) && (
              <p className="alert">
                This payment has been reversed. Retained for history only.
              </p>
            )}
            <p className="fine">
              Manual payment record. This receipt does not constitute bank
              verification.
            </p>
          </article>
        </dialog>
      )}
    </div>
  );
}
function SearchBox({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="search">
      <Search size={16} />
      <input
        aria-label="Search records"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search…"
      />
    </label>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <Layers3 size={26} />
      <p>{text}</p>
    </div>
  );
}
function Stat({
  label,
  value,
  sub,
  icon,
  warning = false,
}: {
  label: string;
  value: string;
  sub: string;
  icon?: ReactNode;
  warning?: boolean;
}) {
  return (
    <section className={`stat-card ${warning ? "warning" : ""}`}>
      <div className="stat-label">
        {label}
        <span>{icon}</span>
      </div>
      <strong className="stat-value">{value}</strong>
      <p>{sub}</p>
    </section>
  );
}
function groupTable(
  groups: Group[],
  select: (group: Group) => void,
  state: State,
) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Chit group</th>
            <th>Chit value</th>
            <th>Members / seats</th>
            <th>Progress</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const count = state.lifts.filter((l) => l.group_id === g.id).length;
            return (
              <tr key={g.id}>
                <td>
                  <button className="group-link" onClick={() => select(g)}>
                    <span className="group-icon">
                      <Layers3 size={19} />
                    </span>
                    <span>
                      <strong>{g.name}</strong>
                      <small>
                        {monthLabel(g.start)} · {g.count} months
                      </small>
                    </span>
                  </button>
                </td>
                <td className="amount">{money(g.value)}</td>
                <td>
                  <span className="seat-dots">
                    <Users size={15} />
                  </span>
                  {state.seats.filter((s) => s.group_id === g.id).length} /{" "}
                  {g.count} seats
                </td>
                <td>
                  <span className="mini-progress">
                    <progress
                      aria-label={`Lift progress for ${g.name}`}
                      max={g.count}
                      value={count}
                    />
                  </span>
                  <small>
                    {count} of {g.count} lifted
                  </small>
                </td>
                <td>
                  <Badge green={g.status === "active"}>{g.status}</Badge>
                </td>
                <td>
                  <button
                    className="icon-button"
                    aria-label={`Open ${g.name}`}
                    onClick={() => select(g)}
                  >
                    <ArrowRight size={17} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!groups.length && (
        <Empty text="No chit groups yet. Create your first group to get started." />
      )}
    </div>
  );
}
