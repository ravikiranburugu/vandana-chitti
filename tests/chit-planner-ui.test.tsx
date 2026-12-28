// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ChitPlanner from "../src/ChitPlanner";
import { money } from "../src/domain";

afterEach(cleanup);

describe("chit planner form", () => {
  it("starts blank and never invents a schedule for an amount/duration combination", async () => {
    render(<ChitPlanner />);
    const user = userEvent.setup();
    expect(
      (
        screen.getByLabelText(
          "Before lifting per month (₹)",
        ) as HTMLInputElement
      ).value,
    ).toBe("");
    await user.selectOptions(screen.getByLabelText("Chit amount"), "20000000");
    await user.selectOptions(screen.getByLabelText("Number of months"), "10");
    expect(
      screen.getAllByRole("textbox", { name: /Month \d+ lift amount/ }),
    ).toHaveLength(10);
    expect(
      (screen.getByLabelText("Month 1 lift amount (₹)") as HTMLInputElement)
        .value,
    ).toBe("");
    await user.click(screen.getByRole("button", { name: "Preview schedule" }));
    expect(screen.getByRole("alert").textContent).toContain(
      "Before-lifting contribution",
    );
    expect(screen.queryByRole("definition")).toBeNull();
  });
  it("previews the explicit sample and clears stale totals after any edit", async () => {
    render(<ChitPlanner />);
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Use ₹1 lakh / 20-month sample" }),
    );
    await user.selectOptions(
      screen.getByLabelText("Preview lifting month"),
      "6",
    );
    await user.click(screen.getByRole("button", { name: "Preview schedule" }));
    expect(screen.getByText(money(11500000))).toBeTruthy();
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(within(rows[5]).getAllByRole("cell").at(-1)?.textContent).toBe(
      money(500000),
    );
    expect(within(rows[6]).getAllByRole("cell").at(-1)?.textContent).toBe(
      money(600000),
    );
    await user.clear(screen.getByLabelText("Month 6 lift amount (₹)"));
    await user.type(
      screen.getByLabelText("Month 6 lift amount (₹)"),
      "100123.45",
    );
    expect(screen.queryByText(money(11500000))).toBeNull();
    await user.click(screen.getByRole("button", { name: "Preview schedule" }));
    expect(screen.getByText(money(10012345))).toBeTruthy();
  });
  it("clamps lifting month when duration shrinks, preserves explicit values and supports clearing", async () => {
    render(<ChitPlanner />);
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Use ₹1 lakh / 20-month sample" }),
    );
    await user.selectOptions(
      screen.getByLabelText("Preview lifting month"),
      "20",
    );
    await user.selectOptions(screen.getByLabelText("Number of months"), "10");
    expect(
      (screen.getByLabelText("Preview lifting month") as HTMLSelectElement)
        .value,
    ).toBe("10");
    await user.selectOptions(screen.getByLabelText("Chit amount"), "50000000");
    expect(
      (screen.getByLabelText("Month 1 lift amount (₹)") as HTMLInputElement)
        .value,
    ).toBe("95000");
    await user.selectOptions(screen.getByLabelText("Number of months"), "30");
    expect(
      screen.getAllByRole("textbox", { name: /Month \d+ lift amount/ }),
    ).toHaveLength(30);
    expect(
      (screen.getByLabelText("Month 20 lift amount (₹)") as HTMLInputElement)
        .value,
    ).toBe("114000");
    expect(
      (screen.getByLabelText("Month 21 lift amount (₹)") as HTMLInputElement)
        .value,
    ).toBe("");
    await user.click(screen.getByRole("button", { name: "Preview schedule" }));
    expect(screen.getByRole("alert").textContent).toContain(
      "Month 21 lift amount",
    );
    await user.click(screen.getByRole("button", { name: "Clear planner" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      (
        screen.getByLabelText(
          "Before lifting per month (₹)",
        ) as HTMLInputElement
      ).value,
    ).toBe("");
  });
});
