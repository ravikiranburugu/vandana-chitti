// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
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

const mock = vi.hoisted(() => ({ command: vi.fn(), load: vi.fn() }));
vi.mock("../src/api", () => ({
  command: mock.command,
  loadState: mock.load,
  supabase: {
    auth: {
      onAuthStateChange: (
        callback: (event: string, session: object) => void,
      ) => {
        queueMicrotask(() =>
          callback("SIGNED_IN", { user: { id: "approved-admin" } }),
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
  it("opens an accessible receipt and invokes browser printing", async () => {
    const state = demoState();
    state.entries.push({ id: "receipt-001", group_id: "demo-group", month_id: "month-1", seat_id: "seat-1", kind: "collection", amount: 200000, date: "2020-02-05", method: "Cash", reference: "Cash receipt", note: "", reverses: null, created_at: "2020-02-05" });
    mock.load.mockResolvedValue(state);
    const print = vi.fn();
    Object.defineProperty(window, "print", { configurable: true, value: print });
    await workspace();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Receipt" }));
    const receipt = await screen.findByRole("dialog", { name: "Payment receipt" });
    expect(receipt.textContent).toContain("receipt-001");
    expect(receipt.textContent).toContain("₹2,000.00");
    await user.click(within(receipt).getByRole("button", { name: "Print / save PDF" }));
    expect(print).toHaveBeenCalledOnce();
    await user.click(within(receipt).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Payment receipt" })).toBeNull();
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
