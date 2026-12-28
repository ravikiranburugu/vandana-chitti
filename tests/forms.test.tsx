// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../src/App";
import { demoState } from "../src/demo";

const mock = vi.hoisted(() => ({
  command: vi.fn(),
  load: vi.fn(),
  access: vi.fn(),
  accounts: vi.fn(),
  manage: vi.fn(),
  change: vi.fn(),
  signIn: vi.fn(),
  authenticated: true,
  autoInitialize: true,
  listener: null as
    null | ((event: string, session: { user: { id: string } } | null) => void),
}));
vi.mock("../src/api", () => ({
  command: mock.command,
  loadState: mock.load,
  loadAccess: mock.access,
  listAccounts: mock.accounts,
  manageAccount: mock.manage,
  changePassword: mock.change,
  signIn: mock.signIn,
  supabase: {
    auth: {
      onAuthStateChange: (
        callback: (event: string, session: object | null) => void,
      ) => {
        mock.listener = callback;
        if (mock.autoInitialize)
          queueMicrotask(() =>
            callback(
              "INITIAL_SESSION",
              mock.authenticated ? { user: { id: "approved-admin" } } : null,
            ),
          );
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      signOut: vi.fn(),
      signInWithPassword: vi.fn(),
    },
  },
}));
beforeEach(() => {
  mock.command.mockReset();
  mock.load.mockReset();
  mock.load.mockResolvedValue(demoState());
  mock.authenticated = true;
  mock.autoInitialize = true;
  mock.access.mockReset();
  mock.access.mockResolvedValue({ role: "admin", member_id: null });
  mock.accounts.mockReset();
  mock.accounts.mockResolvedValue([]);
  mock.manage.mockReset();
  mock.manage.mockResolvedValue({ ok: true });
  mock.change.mockReset();
  mock.change.mockResolvedValue(undefined);
  mock.signIn.mockReset();
  mock.signIn.mockResolvedValue(undefined);
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);
async function workspace() {
  render(<App />);
  await screen.findByRole("heading", { name: "Business overview" });
  await screen.findByRole("button", {
    name: /Vandana · 1 Lakh Chitti February/,
  });
}
describe("administrator forms", () => {
  it("waits for session restoration before showing sign in or loading records", async () => {
    mock.autoInitialize = false;
    render(<App />);
    expect(screen.getByRole("status").textContent).toContain(
      "Restoring your session",
    );
    expect(screen.queryByRole("button", { name: "Sign in securely" })).toBeNull();
    expect(mock.access).not.toHaveBeenCalled();
    expect(mock.load).not.toHaveBeenCalled();
    await act(async () => {
      mock.listener?.("INITIAL_SESSION", { user: { id: "approved-admin" } });
    });
    await screen.findByRole("heading", { name: "Business overview" });
    expect(mock.access).toHaveBeenCalled();
    expect(mock.load).toHaveBeenCalled();
  });

  it("shows sign in when restoration finds no session and clears records on sign out", async () => {
    mock.autoInitialize = false;
    render(<App />);
    await act(async () => mock.listener?.("INITIAL_SESSION", null));
    expect(screen.getByRole("button", { name: "Sign in securely" })).toBeTruthy();
    expect(mock.load).not.toHaveBeenCalled();
    await act(async () =>
      mock.listener?.("SIGNED_IN", { user: { id: "approved-admin" } }),
    );
    await screen.findByRole("heading", { name: "Business overview" });
    await act(async () => mock.listener?.("SIGNED_OUT", null));
    expect(screen.getByRole("button", { name: "Sign in securely" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Business overview" })).toBeNull();
  });
  it("converts an existing phone account from User management without asking for a new password", async () => {
    mock.accounts.mockResolvedValue([
      {
        user_id: "legacy-user",
        role: "member",
        member_id: "member-1",
        name: "Sample Member 01",
        identifier: "+919876543210",
        login_type: "legacy_phone",
        active: true,
        created_at: "2026-01-01",
      },
    ]);
    await workspace();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "User management" }));
    await user.click(
      await screen.findByRole("button", { name: "Set login email" }),
    );
    await user.type(
      screen.getByLabelText("Member login email"),
      "Member@Example.com",
    );
    expect(screen.queryByLabelText("Initial password")).toBeNull();
    const buttons = screen.getAllByRole("button", { name: "Set login email" });
    await user.click(buttons[0]);
    await waitFor(() =>
      expect(mock.manage).toHaveBeenCalledWith({
        action: "set_member_email",
        user_id: "legacy-user",
        identifier: "member@example.com",
      }),
    );
  });
  it("discards delayed record responses when the signed-in identity changes", async () => {
    const alice = demoState();
    alice.members = alice.members.slice(0, 1);
    alice.seats = alice.seats.slice(0, 1);
    const bob = demoState();
    bob.members = bob.members.slice(1, 2);
    bob.seats = bob.seats.slice(1, 2);
    mock.access.mockResolvedValue({ role: "member", member_id: "member-1" });
    mock.load.mockResolvedValue(alice);
    render(<App />);
    await screen.findByRole("heading", { name: "Welcome, Sample Member 01" });
    let finish!: (value: typeof alice) => void;
    mock.load.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Refresh records" }));
    mock.load.mockResolvedValue(bob);
    mock.access.mockResolvedValue({ role: "member", member_id: "member-2" });
    await act(async () => {
      mock.listener?.("SIGNED_IN", { user: { id: "different-member" } });
    });
    await screen.findByRole("heading", { name: "Welcome, Sample Member 02" });
    await act(async () => {
      finish(alice);
    });
    expect(
      screen.getByRole("heading", { name: "Welcome, Sample Member 02" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Welcome, Sample Member 01" }),
    ).toBeNull();
  });
  it("uses one email login form for admins, staff and members", async () => {
    mock.authenticated = false;
    render(<App />);
    const user = userEvent.setup();
    expect(await screen.findByLabelText("Email address")).toBeTruthy();
    expect(screen.queryByLabelText("Phone number")).toBeNull();
    await user.type(
      screen.getByLabelText("Email address"),
      "member@example.com",
    );
    await user.type(screen.getByLabelText("Password"), "a-long-password");
    await user.click(screen.getByRole("button", { name: "Sign in securely" }));
    expect(mock.signIn).toHaveBeenCalledWith(
      "member@example.com",
      "a-long-password",
    );
    expect(screen.getByText("Forgot password?")).toBeTruthy();
  });
  it("shows a member-only workspace and allows password changes with confirmation", async () => {
    mock.access.mockResolvedValue({ role: "member", member_id: "member-1" });
    const state = demoState();
    state.members = state.members.slice(0, 1);
    state.seats = state.seats.slice(0, 1);
    mock.load.mockResolvedValue(state);
    render(<App />);
    await screen.findByRole("heading", { name: "Welcome, Sample Member 01" });
    expect(screen.queryByRole("button", { name: "New chit group" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "User management" }),
    ).toBeNull();
    expect(screen.queryByText("Sample Member 02")).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Change password" }));
    await user.type(screen.getByLabelText("Current password"), "old-password");
    await user.type(screen.getByLabelText("New password"), "new-long-password");
    await user.type(
      screen.getByLabelText("Confirm new password"),
      "new-long-password",
    );
    await user.click(screen.getByRole("button", { name: "Update password" }));
    expect(mock.change).toHaveBeenCalledWith(
      "old-password",
      "new-long-password",
    );
    expect((await screen.findByRole("status")).textContent).toContain(
      "Password changed",
    );
  });
  it("keeps business screens available to staff but hides user management", async () => {
    mock.access.mockResolvedValue({ role: "staff", member_id: null });
    await workspace();
    expect(
      screen.queryByRole("button", { name: "User management" }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "New chit group" })).toBeTruthy();
  });
  it("creates a member login with a normalized email and the selected member link", async () => {
    await workspace();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "User management" }));
    await user.selectOptions(screen.getByLabelText("Account type"), "member");
    await user.selectOptions(
      screen.getByLabelText("Member record"),
      "member-1",
    );
    await user.type(
      screen.getByLabelText("Email address (login ID)"),
      "Member@Example.com",
    );
    await user.type(
      screen.getByLabelText("Initial password"),
      "a-long-password",
    );
    await user.click(screen.getByRole("button", { name: "Create login" }));
    await waitFor(() =>
      expect(mock.manage).toHaveBeenCalledWith({
        action: "create",
        role: "member",
        member_id: "member-1",
        identifier: "member@example.com",
        name: "Sample Member 01",
        password: "a-long-password",
      }),
    );
  });
  it("does not show financial screens when application access is denied", async () => {
    mock.access.mockRejectedValue(new Error("Account disabled"));
    render(<App />);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Account disabled",
    );
    expect(screen.queryByRole("button", { name: "New chit group" })).toBeNull();
  });
  it("opens an accessible receipt and invokes browser printing", async () => {
    const state = demoState();
    state.entries.push({
      id: "receipt-001",
      group_id: "demo-group",
      month_id: "month-1",
      seat_id: "seat-1",
      kind: "collection",
      amount: 200000,
      date: "2020-02-05",
      method: "Cash",
      reference: "Cash receipt",
      note: "",
      reverses: null,
      created_at: "2020-02-05",
    });
    mock.load.mockResolvedValue(state);
    const print = vi.fn();
    Object.defineProperty(window, "print", {
      configurable: true,
      value: print,
    });
    await workspace();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Receipt" }));
    const receipt = await screen.findByRole("dialog", {
      name: "Payment receipt",
    });
    expect(receipt.textContent).toContain("receipt-001");
    expect(receipt.textContent).toContain("₹2,000.00");
    await user.click(
      within(receipt).getByRole("button", { name: "Print / save PDF" }),
    );
    expect(print).toHaveBeenCalledOnce();
    await user.click(within(receipt).getByRole("button", { name: "Close" }));
    expect(
      screen.queryByRole("dialog", { name: "Payment receipt" }),
    ).toBeNull();
  });
  it("submits the explicit sample schedule, exact money, and a retry token", async () => {
    await workspace();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "New chit group" }));
    await user.click(
      screen.getByRole("button", { name: "Use ₹1 lakh sample" }),
    );
    await user.type(screen.getByLabelText("Group name"), "New verified group");
    await user.click(screen.getByRole("button", { name: "Save record" }));
    await waitFor(() => expect(mock.command).toHaveBeenCalledTimes(1));
    const [action, payload, id] = mock.command.mock.calls[0];
    expect(action).toBe("group");
    expect(id).toMatch(/^[a-f0-9-]{36}$/);
    expect(payload).toMatchObject({
      name: "New verified group",
      value: 10000000,
      count: 20,
      start: "2027-02-01",
      before: 500000,
      after: 600000,
    });
    expect(payload.payouts).toEqual(
      Array.from({ length: 20 }, (_, i) => (95000 + i * 1000) * 100),
    );
  });
  it("records a partial collection and preserves the same request ID on an identical retry", async () => {
    mock.command.mockRejectedValueOnce(new Error("Network interrupted"));
    await workspace();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: /Vandana · 1 Lakh Chitti February/ }),
    );
    await user.click(
      screen.getByRole("button", { name: "Record transaction" }),
    );
    await user.selectOptions(screen.getByLabelText("Member seat"), "seat-1");
    await user.type(
      screen.getByLabelText("Amount received / paid (₹)"),
      "2000.01",
    );
    fireEvent.change(screen.getByLabelText("Actual payment date"), {
      target: { value: "2020-02-05" },
    });
    await user.click(screen.getByRole("button", { name: "Save record" }));
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Network interrupted",
    );
    await user.click(screen.getByRole("button", { name: "Save record" }));
    await waitFor(() => expect(mock.command).toHaveBeenCalledTimes(2));
    expect(mock.command.mock.calls[0][1]).toMatchObject({
      group_id: "demo-group",
      month_id: "month-1",
      seat_id: "seat-1",
      kind: "collection",
      amount: 200001,
      date: "2020-02-05",
      method: "Cash",
    });
    expect(mock.command.mock.calls[0][2]).toBe(mock.command.mock.calls[1][2]);
  });
  it("shows only the selected recipient in the payout form", async () => {
    const state = demoState();
    state.lifts.push({
      id: "lift",
      group_id: "demo-group",
      month_id: "month-1",
      seat_id: "seat-2",
    });
    mock.load.mockResolvedValue(state);
    await workspace();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: /Vandana · 1 Lakh Chitti February/ }),
    );
    await user.click(
      screen.getByRole("button", { name: "Record transaction" }),
    );
    await user.selectOptions(
      screen.getByLabelText("Transaction type"),
      "payout",
    );
    const select = screen.getByLabelText("Member seat");
    expect(within(select).getAllByRole("option")).toHaveLength(2);
    expect(
      within(select).getByRole("option", { name: /Sample Member 02/ }),
    ).toBeTruthy();
  });
  it("rejects invalid decimal input before sending a financial command", async () => {
    await workspace();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: /Vandana · 1 Lakh Chitti February/ }),
    );
    await user.click(
      screen.getByRole("button", { name: "Record transaction" }),
    );
    await user.selectOptions(screen.getByLabelText("Member seat"), "seat-1");
    await user.type(
      screen.getByLabelText("Amount received / paid (₹)"),
      "2000.001",
    );
    await user.click(screen.getByRole("button", { name: "Save record" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "two decimal",
    );
    expect(mock.command).not.toHaveBeenCalled();
  });
});
