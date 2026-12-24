# SpendSense AI

**Tagline:** Track less. Understand more. Spend smarter.

**In one sentence:** SpendSense AI turns everyday expenses into predictive financial intelligence, so you can fix a budget before it breaks.

## The problem

Budgeting apps look backwards. They show a red bar after the money is spent, when nothing can be done. Small subscriptions go unnoticed, and nobody can easily see what a change of habit is worth over a year.

## The solution

- **Early Warning System.** Projects each budget to month end and warns while there is still time, with evidence, arithmetic and a next step.
- **Financial Digital Twin.** A safe copy of your typical month. Change a habit, see the next 12 months, and turn the result into a budget.
- **Subscription Leak Detector.** Finds repeating charges, overlaps and price rises, and shows the yearly cost.
- **Smart Receipt Scanner.** Reads receipts on the device. You approve every value.
- **Spending Intelligence and Sense AI.** Ranked insights and plain-language answers, always with the figures behind them.

## What makes it different

1. **It explains itself.** Every warning, insight and score shows how it was calculated.
2. **It cannot quietly make up numbers.** Code calculates and AI only phrases. A reply with an unverified figure is discarded.
3. **It is private by default.** No sign-up and no bank login. Entries stay on the device unless you create an account.
4. **It works without paid services**, and offline after the first visit.

## How we built it

Next.js, TypeScript, Tailwind CSS, Recharts, Tesseract.js, Neon Postgres and the Claude API. The finance engine is a separate library of pure functions. The database rules are tested in a real Postgres engine, including attempts to read another user's data.

## Challenges

- **Honest forecasts.** One large purchase or a rent payment can wreck a simple average. Known bills and one-offs are separated from everyday spending, and the range is always shown.
- **Trustworthy AI.** We check each figure in a reply against the calculated facts before showing it.
- **Private receipt scanning.** Text recognition runs entirely in the browser, from files we host ourselves.

## Current status

Everything in the demo works today. Accounts and cloud sync run on Neon and are optional. The live AI connection is built and tested with a stand-in model, but not yet run against the live service. Forecast accuracy has not been measured with real users.

## What is next

- Measure forecast accuracy with volunteer users
- Shared household budgets
- Receipts in more languages
- Read-only bank import where open banking allows it
