import { paise } from "./domain";

export type ChitPlanInput = {
  value: number;
  months: number;
  before: string;
  after: string;
  liftingMonth: number;
  payouts: string[];
};

export function previewChit(input: ChitPlanInput) {
  if (![10000000, 20000000, 50000000].includes(input.value))
    throw new Error("Choose a chit amount of ₹1 lakh, ₹2 lakh or ₹5 lakh.");
  if (![10, 20, 30].includes(input.months))
    throw new Error("Choose a duration of 10, 20 or 30 months.");
  if (
    !Number.isInteger(input.liftingMonth) ||
    input.liftingMonth < 1 ||
    input.liftingMonth > input.months
  )
    throw new Error("Choose a lifting month within the selected duration.");
  if (input.payouts.length !== input.months)
    throw new Error("Enter one lift amount for each month.");
  const amount = (value: string, label: string) => {
    try {
      return paise(value.trim());
    } catch {
      throw new Error(
        `${label}: enter an amount from ₹0.01 to ₹1 crore, with no more than two decimal places.`,
      );
    }
  };
  const before = amount(input.before, "Before-lifting contribution");
  const after = amount(input.after, "From-lifting-month contribution");
  if (after < before)
    throw new Error(
      "The contribution from the lifting month must be at least the before-lifting contribution.",
    );
  const rows = input.payouts.map((value, index) => ({
    month: index + 1,
    payout: amount(value, `Month ${index + 1} lift amount`),
    contribution: index + 1 >= input.liftingMonth ? after : before,
  }));
  return {
    before,
    after,
    rows,
    totalContribution: rows.reduce((sum, row) => sum + row.contribution, 0),
    selectedPayout: rows[input.liftingMonth - 1].payout,
  };
}

export type ChitPlanPreview = ReturnType<typeof previewChit>;
