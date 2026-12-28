export function generateChitSchedule(value: number, months: number) {
  if (![10000000, 20000000, 50000000].includes(value))
    throw new Error("Choose a chit amount of ₹1 lakh, ₹2 lakh or ₹5 lakh.");
  if (![10, 20, 30].includes(months))
    throw new Error("Choose a duration of 10, 20 or 30 months.");
  // Approved automatic rule. Round each monthly rate to integer paise first;
  // use their displayed difference for every subsequent lift increment.
  const before = Math.round(value / months);
  const after = Math.round((before * 6) / 5);
  const increment = after - before;
  return {
    value,
    months,
    before,
    after,
    rows: Array.from({ length: months }, (_, index) => ({
      month: index + 1,
      payout: value - before + index * increment,
    })),
  };
}

export type ChitSchedule = ReturnType<typeof generateChitSchedule>;
