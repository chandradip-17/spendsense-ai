# SpendSense AI

**Track less. Understand more. Spend smarter.**

SpendSense AI turns everyday expenses into forecasts, warnings and decisions. Most trackers report what you spent. This one tells you where the month is heading while you can still change it.

It runs fully on its own: no sign-up, no API key, no bank connection. The demo opens with six months of synthetic data.

## Run it

You need [Node.js](https://nodejs.org) 20.9 or newer.

```bash
npm install
npm run dev
```

Open <http://localhost:3000> and choose **Launch Interactive Demo**, or **Start Judge Demo** for a guided three-minute tour.

For a production build (this one also works offline after the first visit):

```bash
npm run build
npm start
```

## What it does

| Feature | What you get |
| --- | --- |
| **Financial Early Warning System** | Projects each budget to month end, with a likely range, evidence, the calculation and a next step |
| **Financial Digital Twin** | Change income or habits on a copy of your typical month, compare 3, 6 and 12 months, then turn it into budgets |
| **Subscription Leak Detector** | Finds repeating charges, price rises and overlapping services, with a yearly cost |
| **Smart Receipt Scanner** | Reads receipts in the browser with Tesseract. You confirm every value before it is saved |
| **AI Spending Intelligence** | Ranked insights on trends, spikes and habits, each showing its figures |
| **Sense AI assistant** | Answers questions from calculated facts and labels which engine wrote the answer |

Also included: sentence entry ("Spent 45 on lunch at Starbucks yesterday"), CSV import and export, learned categories, rollover budgets, a financial health score, reports, five currencies with explicit rates, and dark and light themes.

## Optional services

Copy `.env.example` to `.env.local` and restart. Every variable is optional and explained in that file.

### AI model

With a model connected, Claude phrases the assistant's answers, categorizes merchants the rules do not know, and can read receipt images if you switch on AI vision. Without one, built-in rules do all of this.

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

If you use `ant auth login`, also set `AI_PROVIDER=anthropic`. On a server, set `ANTHROPIC_API_KEY`.

- The default model is `claude-opus-5-6`, which requires 30-day data retention on your Anthropic account. Choose another with `ANTHROPIC_MODEL`.
- Server-side fallback is on: if the model's safety checks decline a request, the API retries it on a fallback model.
- To use a different vendor, implement the `AiProvider` interface in `src/lib/ai/server/provider.ts`.

### Accounts and sync

Create a [Supabase](https://supabase.com) project, run the migration, and set the two `NEXT_PUBLIC_SUPABASE_*` variables. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Tests

```bash
npm run check
```

This runs the linter, type check, unit and integration tests, and the production build. Browser tests then run against that build:

```bash
npx playwright install chromium
npm run test:e2e
```

To use a browser you already have, skip the install and set `PW_CHANNEL` to `msedge` or `chrome`. To test a deployed copy instead, set `E2E_BASE_URL` to its address.

- **Unit:** money, dates, forecasts, recurring detection, simulator, health score, parsing, assistant and sync.
- **Integration:** API routes with a stand-in model, and the real SQL migration in an in-process Postgres, including cross-user access attempts.
- **Browser:** the main user journeys, the full judge demo, offline use, and page width on a phone.

## How it is built

Next.js (App Router), strict TypeScript, Tailwind CSS, Radix UI, Recharts, Framer Motion, Zustand, Zod, Supabase and Tesseract.js.

```
src/app             Pages and API routes
src/components      Interface, one folder per feature
src/lib/finance     Calculation engine: pure functions, no interface code
src/lib/ai          Assistant, grounding check, model adapter
src/lib/receipts    OCR and receipt parsing
src/lib/store       Browser state and persistence
supabase/migrations Schema and row-level security
tests               Unit, integration and browser tests
```

Every figure comes from `src/lib/finance`. A language model only phrases results, and a reply containing a figure that is not in the calculated facts is thrown away. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Privacy and security

- Without an account, entries stay in your browser's storage, which is not encrypted. Anyone using the same browser profile can see them.
- The app never asks for bank credentials.
- API keys stay on the server. Notes and your name are never sent to a model.
- Merchant names and receipt text are treated as untrusted data, never as instructions.
- With accounts on, row-level security limits each user to their own rows and receipt images.
- You can export or delete all your data in Settings.

This is a hackathon project. It has not had an independent security audit and makes no compliance claims. It gives educational insights, not regulated financial advice.

## Known limits

- **Accounts and the live model have not been tested against real services.** No credentials were available while building. The SQL and access rules are tested in a local Postgres, and the AI routes with a stand-in model.
- Sync loads changes from other devices when the app opens, not live. If two devices edit the same entry, the last one to sync wins.
- Exchange rates are entered by hand. No live rates are used.
- Receipt parsing expects printed receipts in English. PDFs are not supported.
- Rate limits are counted per server instance. Use a shared store if you run several.
- Forecasts are estimates. They settle after about two weeks of data, and say so when there is less.

## More

- [Architecture](docs/ARCHITECTURE.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Demo script](docs/DEMO_SCRIPT.md)
- [Hackathon submission](docs/SUBMISSION.md)
