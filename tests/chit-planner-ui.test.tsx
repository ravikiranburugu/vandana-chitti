// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ChitPlanner from "../src/ChitPlanner";
import { money } from "../src/domain";

afterEach(cleanup);
describe("automatic chit planner", () => {
  it("needs only two selectors and a button, without manual amount entry", async () => {
    render(<ChitPlanner />);
    const user = userEvent.setup();
    expect(screen.getAllByRole("combobox")).toHaveLength(2);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show schedule" }));
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(21);
    expect(
      within(rows[1])
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual([money(500000), money(600000), money(9500000)]);
    expect(within(rows[20]).getAllByRole("cell").at(-1)?.textContent).toBe(
      money(11400000),
    );
  });
  it("clears the previous schedule when a filter changes and recalculates on demand", async () => {
    render(<ChitPlanner />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Show schedule" }));
    await user.selectOptions(screen.getByLabelText("Chit amount"), "20000000");
    expect(screen.queryByRole("table")).toBeNull();
    await user.selectOptions(screen.getByLabelText("Number of months"), "10");
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show schedule" }));
    const customRows = within(screen.getByRole("table")).getAllByRole("row");
    expect(customRows).toHaveLength(11);
    expect(
      within(customRows[1])
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual([money(2000000), money(2400000), money(18000000)]);
    expect(
      within(customRows[10]).getAllByRole("cell").at(-1)?.textContent,
    ).toBe(money(21600000));
    await user.selectOptions(screen.getByLabelText("Chit amount"), "10000000");
    await user.selectOptions(screen.getByLabelText("Number of months"), "20");
    await user.click(screen.getByRole("button", { name: "Show schedule" }));
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(
      21,
    );
  });
});
