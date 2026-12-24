# Architecture

```mermaid
flowchart TB
  subgraph Browser
    UI[Pages and components]
    Store[Store<br/>demo and personal data]
    LS[(Local storage)]
    Engine[Finance engine<br/>pure functions]
    Rules[Built-in assistant<br/>and category rules]
    OCR[Tesseract OCR<br/>web worker]
    Sync[Sync]
  end
  subgraph Server[Next.js server]
    AIR[/api/ai/*<br/>limits, validation/]
    Facts[Fact sheet and<br/>grounding check]
    SyncR[/api/auth, sync, receipts<br/>limits, validation/]
  end
  Claude[Claude API<br/>optional]
  Neon[(Neon<br/>sign-in and Postgres<br/>optional)]

  UI <--> Store <--> LS
  Store --> Engine --> UI
  UI --> Rules --> Engine
  UI --> OCR
  UI -.-> AIR -.-> Facts -.-> Claude
  Store -.-> Sync -.-> SyncR -.-> Neon
```

Dotted lines exist only when that service is configured.

## Main decisions

**Local first.** The browser copy is the source the app reads. This makes the demo instant, private and usable offline. Demo and personal data are separate workspaces, so resetting one never touches the other.

**Numbers come from code, words may come from a model.** `src/lib/finance` calculates everything. For a question, the server recalculates the facts from validated data, asks the model to phrase them, then checks every figure in the reply. An unverified figure means the reply is dropped and the built-in answer is shown.

**Money is whole minor units.** Amounts are integers (cents, paise, yen), so totals never drift. A purchase in another currency keeps its original amount, currency and rate next to the converted amount.

## How the main results are calculated

**Forecast** = spent so far + known charges still due + everyday daily rate × days left. Recurring charges and one-off outliers are left out of the daily rate, so a bill is never counted twice. Early in the month the rate leans on the last 42 days, and shifts to this month's pace as days pass. The range covers about 80% of outcomes, based on how much daily spending varies.

**Recurring payments** are found from regular timing and similar amounts. Confidence is shown, and you can confirm, dismiss or mark each one as cancelled. The app cannot know whether you use a service, so it never says one is unused.

**Digital Twin** takes average monthly figures as a baseline, then repeats the changed month. It assumes no interest, inflation or one-off costs, and says so on screen.

**Health score** (0 to 100, not a credit score):

| Part | Points |
| --- | --- |
| Budget adherence | 30 |
| Savings rate | 25 |
| Spending stability | 20 |
| Recurring expense burden | 15 |
| Savings goal progress | 10 |

If a part cannot be measured, the score is marked incomplete instead of guessed.

## Data and access

The tables are `profiles`, `user_preferences`, `categories`, `merchant_rules`, `transactions`, `receipts`, `receipt_images`, `budgets`, `subscriptions`, `savings_goals`, `scenarios` and `insights`.

- Every user-owned row carries the owner's id, and row-level security checks it on each read and write.
- Only the server talks to Neon, and it holds no database password. It asks Neon Auth for a short-lived token for the signed-in user and calls the Data API with it, so Postgres itself decides what that user may touch.
- The browser reaches sign-in through `/api/auth`, which passes on only the requests the app uses and limits attempts per visitor.
- `load_workspace`, `apply_changes`, `delete_my_data` and the two receipt image functions run with the caller's own rights, so the same rules apply inside them.
- `apply_changes` is one transaction: a batch is saved completely or not at all.
- Receipt images are shrunk in the browser, which also drops the photo's location data, then stored in Postgres under the same owner-only rule. Each can be up to 1 MB, with 200 per account. An image is deleted with its receipt.
- Insights are recalculated, not stored. The `insights` table only records which alerts were read.

## Untrusted input

| Input | Protection |
| --- | --- |
| Forms, CSV files, backups | Checked with Zod. Exported CSV cells cannot run as spreadsheet formulas |
| Images | 8 MB limit, and the file's real signature is checked |
| Merchant names, receipt text | Sent to a model only as JSON data, with structured output. No tools are available to it |
| API requests | Size limits, same-site check, rate limits, and generic error messages |

Logs record the type of failure only, never questions, amounts or images.
