# Automatic chit planner

## Frontend goal and screen map

Administrators and staff open **Chit planner** from the workspace sidebar. Select **Chit amount** (₹1/₹2/₹5 lakh) and **Number of months** (10/20/30), then click **Show schedule**. There are no manual rates, monthly amount inputs, lifting-month selector or sample-loading step. The page is also available in the explicitly fictional sample workspace and grants no business access to member logins.

The result shows the before-lifting monthly payment, monthly payment from the lifting month, first/final lift amounts, and a full table for each month. Collections are due on the 5th–10th, with lift payment scheduled on the 10th. The higher rate applies starting in the lifting month itself.

## User-approved automatic rule

The user confirmed this rule for all nine amount/duration combinations:

1. Before-lifting contribution = chit amount ÷ number of months, rounded to the nearest paise.
2. Contribution from the lifting month = that rounded contribution × 1.2, rounded to the nearest paise.
3. First lift amount = chit amount − before-lifting contribution.
4. Each later lift increases by the difference between the two rounded contribution rates.

Calculations use integer paise. Every payout is the first payout plus a whole-number multiple of the increment. With 30-month plans, rounding the rates can make the final payout differ slightly from a formula using unrounded rates; the displayed rates determine the increment.

| Plan | Before lifting | From lifting month | First lift | Last lift |
| --- | --- | --- | --- | --- |
| Supplied ₹1 lakh / 20 months | ₹5,000 | ₹6,000 | ₹95,000 | ₹1,14,000 |
| Confirmed ₹2 lakh / 10 months | ₹20,000 | ₹24,000 | ₹1,80,000 | ₹2,16,000 |
| Rounded ₹1 lakh / 30 months | ₹3,333.33 | ₹4,000 | ₹96,666.67 | ₹1,16,000.10 |

The planner is a schedule preview for one seat. It does not show collected cash, a receipt, profit, expenses or separate fees. It does not create a group or overwrite any saved contribution/payout schedule. Existing group creation and payout editing remain explicit.

## Component, data and state requirements

`ChitPlanner.tsx` owns the two selectors and generated result; `plannerCalculations.ts` generates and validates the schedule. `App.tsx` provides sidebar navigation. Existing form controls, panel/table styles and INR formatting are reused. No Supabase call, SQL migration, new variable or new dependency is needed.

Before clicking the button, the page shows an instruction and no schedule. Changing either selector clears the previous result to prevent stale amounts. Results appear only after the button is clicked again. Labels identify both selectors; summaries announce updates and invalid combinations show an alert. The controls/cards stack on mobile, and the table scrolls inside a labelled keyboard-focusable region. Leaving or reloading the page clears its temporary state.

## Verification and release

Calculation tests cover the complete supplied sample, the confirmed ₹2 lakh/10-month example, all nine combinations, 30-month rounding and invalid values. UI tests cover the two selectors, lack of manual inputs, button-driven generation, filter changes and staff navigation without business writes.

Final verification passed: all 73 tests across eleven files with one worker, lint, TypeScript and the production build. The initial implementation exposed a Windows case-only filename collision; the calculation module was renamed to `plannerCalculations.ts`. A test process also exhausted local memory while other checks ran; rerunning the complete suite alone passed. These earlier failures are resolved in the final checks.

Chrome checks used the locally built application with Supabase disabled and the fictional sample workspace. Verified the ₹1 lakh/20-month schedule, the ₹2 lakh/10-month result, filter changes clearing stale results, two selectors with zero text-entry inputs, and no captured console errors. At a requested 390px phone viewport, document content width and scroll width were both 375px (scrollbar excluded); the monthly table scrolled internally. The viewport override was reset and the temporary preview server stopped. Hosted publication and authenticated hosted smoke checks were not performed.

The change requires normal frontend publication through the Git UI and Cloudflare only. No new Supabase migration or function change belongs to this page. Any earlier pending staff-only migration remains a separate prerequisite for that earlier access-control change. No new schedule rule or security exception is assumed beyond the explicit user confirmation above.
