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
  it("edits an existing member, retries safely and opens a blank form for a new member", async () => {
    mock.command.mockRejectedValueOnce(new Error("Please retry"));
    await workspace();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Members" }));
    await user.click(
      screen.getByRole("button", { name: "Edit Sample Member 01" }),
    );
    expect((screen.getByLabelText("Full name") as HTMLInputElement).value).toBe(
      "Sample Member 01",
    );
    await user.clear(screen.getByLabelText("Full name"));
    await user.type(screen.getByLabelText("Full name"), "Updated member");
    await user.clear(screen.getByLabelText("Phone number (optional)"));
    await user.type(
      screen.getByLabelText("Phone number (optional)"),
      "9876543210",
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Please retry",
    );
    expect(screen.getByRole("dialog", { name: "Edit member" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mock.command).toHaveBeenCalledTimes(2));
    expect(mock.command.mock.calls[0]).toEqual([
      "update_member",
      { member_id: "member-1", name: "Updated member", phone: "9876543210" },
      expect.any(String),
    ]);
    expect(mock.command.mock.calls[0][2]).toBe(mock.command.mock.calls[1][2]);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Edit member" })).toBeNull(),
    );
    await user.click(screen.getByRole("button", { name: "Add member" }));
    expect((screen.getByLabelText("Full name") as HTMLInputElement).value).toBe(
      "",
    );
    expect(
      (screen.getByLabelText("Phone number (optional)") as HTMLInputElement)
        .value,
    ).toBe("");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mock.command).toHaveBeenCalledTimes(2);
    expect(mock.manage).not.toHaveBeenCalled();
  });

  it("separates group information and shares the selected month between schedule and collections", async () => {
    await workspace();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: /Vandana · 1 Lakh Chitti February/ }),
    );
    expect(
      screen
        .getByRole("tab", { name: "Overview" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("Before lifting / seat")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Record transaction" }),
    ).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Seat collections" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "New chit group" })).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Monthly schedule" }));
    await user.selectOptions(
      screen.getByLabelText("Schedule month"),
      "month-2",
    );
    expect(screen.getByText("INSTALMENT 2")).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "Seats & collections" }));
    expect(
      (screen.getByLabelText("Collection month") as HTMLSelectElement).value,
    ).toBe("month-2");
    expect(
      screen.getByRole("region", { name: "Seat collections" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit payout" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Record collection" }));
    await user.selectOptions(screen.getByLabelText("Member seat"), "seat-1");
    await user.type(screen.getByLabelText("Amount received / paid (₹)"), "100");
    await user.click(screen.getByRole("button", { name: "Save record" }));
    expect(mock.command).toHaveBeenCalledWith(
      "entry",
      expect.objectContaining({ month_id: "month-2", kind: "collection" }),
      expect.any(String),
    );
    const tab = screen.getByRole("tab", { name: "Seats & collections" });
    tab.focus();
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(
      screen.getByRole("tab", { name: "Overview" }),
    );
    expect(
      screen
        .getByRole("tab", { name: "Overview" })
        .getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("keeps draft membership separate and allows removing an assigned seat", async () => {
    const state = demoState();
    state.groups[0].status = "draft";
    state.seats = state.seats.slice(0, 1);
    mock.load.mockResolvedValue(state);
    await workspace();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: /Vandana · 1 Lakh Chitti February/ }),
    );
    await user.click(screen.getByRole("tab", { name: "Seats & collections" }));
    expect(
      screen.getByRole("heading", { name: "Draft membership" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Seat collections" }),
    ).toBeNull();
    expect(
      (
        screen.getByRole("button", {
          name: "Review & activate",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    await user.click(
      screen.getByRole("button", { name: "Remove Sample Member 01, seat 1" }),
    );
    await waitFor(() =>
      expect(mock.command).toHaveBeenCalledWith(
        "remove_seat",
        { group_id: "demo-group", seat_id: "seat-1" },
        expect.any(String),
      ),
    );
  });

  it("lets staff open a new chit preview without writing business data", async () => {
    mock.access.mockResolvedValue({ role: "staff", member_id: null });
    await workspace();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Chit planner" }));
    expect(screen.getByRole("heading", { name: "Chit planner" })).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Export transactions" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show schedule" }));
    expect(
      screen.getByRole("heading", {
        name: "Monthly payment and lift schedule",
      }),
    ).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(mock.command).not.toHaveBeenCalled();
    expect(mock.manage).not.toHaveBeenCalled();
  });
  it("waits for session restoration before showing sign in or loading records", async () => {
    mock.autoInitialize = false;
    render(<App />);
    expect(screen.getByRole("status").textContent).toContain(
      "Restoring your session",
    );
    expect(
      screen.queryByRole("button", { name: "Sign in securely" }),
    ).toBeNull();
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
    expect(
      screen.getByRole("button", { name: "Sign in securely" }),
    ).toBeTruthy();
    expect(mock.load).not.toHaveBeenCalled();
    await act(async () =>
      mock.listener?.("SIGNED_IN", { user: { id: "approved-admin" } }),
    );
    await screen.findByRole("heading", { name: "Business overview" });
    await act(async () => mock.listener?.("SIGNED_OUT", null));
    expect(
      screen.getByRole("button", { name: "Sign in securely" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Business overview" }),
    ).toBeNull();
  });
  it("adds a member with just name and phone without creating a login", async () => {
    await workspace();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Members" }));
    await user.click(screen.getByRole("button", { name: "Add member" }));
    await user.type(screen.getByLabelText("Full name"), "New Member");
    await user.type(
      screen.getByLabelText("Phone number (optional)"),
      "9876543210",
    );
    expect(screen.queryByLabelText("Email address (login ID)")).toBeNull();
    expect(screen.queryByLabelText("Initial password")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save record" }));
    expect(mock.command).toHaveBeenCalledWith(
      "member",
      { name: "New Member", phone: "9876543210" },
      expect.any(String),
    );
    expect(mock.manage).not.toHaveBeenCalled();
  });
  it("discards delayed record responses when the signed-in identity changes", async () => {
    let finish!: (value: ReturnType<typeof demoState>) => void;
    mock.load.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    render(<App />);
    await waitFor(() => expect(mock.load).toHaveBeenCalledTimes(1));
    const user = userEvent.setup();
    mock.load.mockResolvedValue({ ...demoState(), members: [] });
    mock.access.mockResolvedValue({ role: "staff", member_id: null });
    await act(async () =>
      mock.listener?.("SIGNED_IN", { user: { id: "different-staff" } }),
    );
    await screen.findByRole("heading", { name: "Business overview" });
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "User management" }),
      ).toBeNull(),
    );
    await act(async () => finish(demoState()));
    await user.click(screen.getByRole("button", { name: "Members" }));
    expect(screen.queryByText("Sample Member 01")).toBeNull();
    expect(
      screen.getByText("Add your first member to get started."),
    ).toBeTruthy();
  });
  it("uses one email login form for admins and staff", async () => {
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
  it("allows staff to change their password with confirmation", async () => {
    mock.access.mockResolvedValue({ role: "staff", member_id: null });
    await workspace();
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
  it("creates staff logins without a member-account choice", async () => {
    await workspace();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "User management" }));
    expect(screen.queryByLabelText("Account type")).toBeNull();
    expect(screen.queryByLabelText("Member record")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Set login email" }),
    ).toBeNull();
    await user.type(screen.getByLabelText("Staff name"), "Office Staff");
    await user.type(
      screen.getByLabelText("Email address (login ID)"),
      "Staff@Example.com",
    );
    await user.type(
      screen.getByLabelText("Initial password"),
      "a-long-password",
    );
    await user.click(
      screen.getByRole("button", { name: "Create staff login" }),
    );
    expect(mock.manage).toHaveBeenCalledWith({
      action: "create",
      role: "staff",
      member_id: null,
      name: "Office Staff",
      identifier: "staff@example.com",
      password: "a-long-password",
    });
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
    await user.click(screen.getByRole("tab", { name: "Monthly schedule" }));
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
    await user.click(screen.getByRole("tab", { name: "Monthly schedule" }));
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
    await user.click(screen.getByRole("tab", { name: "Monthly schedule" }));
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
