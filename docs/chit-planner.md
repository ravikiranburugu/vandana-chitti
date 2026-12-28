# New chit planner

## Frontend goal and screen map

Administrators and staff open **Chit planner** from the workspace sidebar to preview a new chit. It is also available in the explicitly fictional sample workspace. It does not grant access to existing member logins or make any backend write.

Choose a chit amount (₹1/₹2/₹5 lakh), duration (10/20/30 months) and hypothetical lifting month. Enter the contribution before lifting, contribution starting in the lifting month, and one lift amount for each month. Select **Preview schedule**. The table shows both contribution rates, manually entered lift amounts, and the selected seat's contribution each month. Summary cards show total contributions for one seat, the selected month's payout and the lifting-month contribution. Collections remain due on the 5th–10th and payouts scheduled on the 10th.

## Data and calculations

`src/plannerCalculations.ts` validates monetary values using the existing integer-paise parser. It does not infer rates or payouts from chit value/duration. The after-lifting rate applies in the lifting month itself and must be at least the before-lifting rate, matching existing group rules. Each monthly payout can differ and is retained exactly as entered. Total contribution is the sum for one hypothetical seat; it is not business cash, a receipt or profit. Fees and expenses are outside this preview.

The labelled sample button loads only the supplied ₹1 lakh / 20-month schedule: ₹5,000 before lifting, ₹6,000 from the lifting month, and payouts ₹95,000–₹1,14,000. The preview starts with blank money inputs. Changing amount/duration preserves explicit entries without scaling them; reducing duration ignores later months and increasing it restores earlier entries. New months remain blank. The lifting-month selector is clamped when duration shrinks. Every input edit clears the previous calculated result to prevent stale totals. Clear planner resets all entries.

## Components and states

`ChitPlanner.tsx` owns temporary form state; `App.tsx` provides navigation. Existing fields, panels, buttons, rupee formatting and table styles are reused. No Supabase API, migration, variable or new dependency is required. Inputs are local to the open page and are discarded when leaving/reloading it. There is no save/export/create action in this feature.

The form shows a blank-state instruction until calculated, explicit validation errors for invalid/missing amounts, and a completed summary/table after successful calculation. Labels identify every selector and monthly payout field; errors use an alert and summaries announce updates. Mobile layouts stack form controls and summary cards; the schedule table scrolls within a labelled, keyboard-focusable region.

## Verification and release

Calculation tests cover lifting-month boundaries, exact decimal amounts, manual payout preservation and invalid/incomplete schedules. UI tests cover selectors, the sample, recalculation, stale-preview removal, changing duration, clearing, and staff navigation without business writes. Hosted publication and browser checks are reported separately in the task handoff. No new financial schedule formula or security exception is assumed. Normal frontend publication through the Git UI and Cloudflare is sufficient for this page; any earlier pending staff-only migration remains a separate prerequisite for that earlier access-control change.
