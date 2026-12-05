# Finance App API

Backend API for a personal finance application.

## Technologies

* NestJS
* TypeScript
* PostgreSQL
* TypeORM
* JWT
* Docker
* Jest

## Architecture

`src/main.ts` starts the HTTP API and applies global DTO validation.
`src/app.module.ts` registers Users, Auth, Accounts, Categories,
Transactions, and Budgets. It also configures TypeORM for PostgreSQL. The TypeORM CLI uses
`src/database/data-source.ts` to load migrations.

## Installation

Clone the repository:

```bash
git clone https://github.com/andres2127/finance-app.git
cd finance-app
```

Start PostgreSQL:

```bash
docker compose up -d
```

Go to the backend:

```bash
cd finance_app_be
```

Install the dependencies:

```bash
npm install
```

Create the environment file:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Run the migrations:

```bash
npm run migration:run
```

Start the application:

```bash
npm run start:dev
```

The API runs at:

```text
http://localhost:3000
```

## Environment Variables

```env
PORT=3000

DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=
DB_DATABASE=finance_app

JWT_SECRET=
JWT_ACCESS_EXPIRES_IN=3600
```

The database information must match the values in `compose.yaml`.

## Endpoints

### Users

| Method | Endpoint    | Description             |
| ------ | ----------- | ----------------------- |
| POST   | `/users`    | Create a user           |
| GET    | `/users/me` | Get the current user    |
| PATCH  | `/users/me` | Update the current user |
| DELETE | `/users/me` | Delete the current user |

### Authentication

| Method | Endpoint      | Description                    |
| ------ | ------------- | ------------------------------ |
| POST   | `/auth/login` | Log in and get an access token |

### Accounts

| Method | Endpoint        | Description             |
| ------ | --------------- | ----------------------- |
| POST   | `/accounts`     | Create an account       |
| GET    | `/accounts`     | Get the user's accounts |
| GET    | `/accounts/:id` | Get an account          |
| PATCH  | `/accounts/:id` | Update an account       |
| DELETE | `/accounts/:id` | Archive an account      |

Each account stores one balance in one currency, either `COP` or `USD`.
Accounts and transaction DTOs share these allowed currency values.

### Categories

| Method | Endpoint          | Description              |
| ------ | ----------------- | ------------------------ |
| POST   | `/categories`     | Create a category        |
| GET    | `/categories`     | Get available categories |
| GET    | `/categories/:id` | Get a category           |
| PATCH  | `/categories/:id` | Update a category        |
| DELETE | `/categories/:id` | Archive a category       |

Categories can be:

```text
income
expense
```

Example:

```json
{
  "name": "Pets",
  "type": "expense",
  "color": "#84A98C",
  "icon": "paw-print"
}
```

The application includes default categories. These categories cannot be edited or deleted by users.

Personal categories can only be accessed by the user who created them.

Default categories have a `code` that the frontend can use to show the name in English or Spanish.

### Transactions

| Method | Endpoint | Behavior |
| ------ | -------- | -------- |
| POST | `/transactions` | Record an income or expense |
| POST | `/transactions/transfer` | Move funds between two accounts in the same currency |
| GET | `/transactions` | List the authenticated user's transactions |
| GET | `/transactions/:id` | Get a transaction by UUID |
| GET | `/transactions/summary/by-category` | Summarize completed expenses by period, category, and currency |
| POST | `/transactions/:id/reverse` | Reverse a transaction and update the affected balances |
| PATCH | `/transactions/:id` | Placeholder response |

All transaction routes require a bearer token. The creation routes return `201 Created` with the
saved transaction, including `currency`. Use account and category UUIDs in
the requests. Send a positive numeric `amount` with up to two decimal places.
`description` (up to 255 characters) and `transactionDate` (ISO 8601) are optional.

For an income or expense, send a category of the matching type. The service
verifies that the account belongs to the authenticated user and that the
category is active and belongs to the user or the system. The requested
currency must match the account currency. A mismatch returns `400` with both
currencies, for example `This account uses COP, but the transaction uses USD`.
The service saves the currency from the validated account and updates its
balance in the same database transaction.
An expense above the locked account's available balance returns
`400 Insufficient funds` without saving the account or transaction.
An expense equal to the available balance is accepted and leaves zero.

```json
{
  "type": "income",
  "accountId": "11111111-1111-4111-8111-111111111111",
  "categoryId": "22222222-2222-4222-8222-222222222222",
  "amount": 100,
  "currency": "USD"
}
```

For a transfer, use two distinct active accounts owned by the authenticated
user. Both accounts must match the requested currency. A mismatch returns
`400` identifying the account and currency. When both currencies match but
the origin balance is too low, the response is `400` with `Insufficient funds`.
The service locks both accounts in a fixed order and saves both balance
updates and the transfer together. A transfer of 100 USD debits 100 USD from
the origin and credits 100 USD to the destination.

```json
{
  "accountId": "11111111-1111-4111-8111-111111111111",
  "destinationAccountId": "33333333-3333-4333-8333-333333333333",
  "amount": 100,
  "currency": "USD"
}
```

#### List and retrieve transactions

`GET /transactions` returns the authenticated user's movements ordered by
`transactionDate`, `createdAt`, and `id`, each descending. An empty list
returns `200 OK` with `[]`.

`GET /transactions/:id` returns the same fields for one movement. An invalid
UUID returns `400`. A missing UUID or a transaction belonging to another user
returns `404 Transaction not found`.

Both routes return `id`, `type`, `status`, `amount` (a decimal string),
`currency`, `description`, `transactionDate`, `accountId`,
`destinationAccountId`, `categoryId`, and `categoryName`. Transfers have
`categoryName: null`, and historical movements may have `currency: null`.

#### Reverse a transaction

Send `POST /transactions/:id/reverse` with the transaction UUID and no body.
The operation subtracts an income, credits back an expense, or debits a
transfer's destination and credits its origin. It saves the balance changes,
`status: "reversed"`, and `reversedAt` together and returns the updated
movement with `200 OK`.

An invalid UUID returns `400`. A missing or inaccessible movement returns
`404`, and an already reversed movement returns `409`. The operation also
returns `400` if the debit would exceed the available balance or the stored
currency is unknown or differs from an affected account's current currency.

#### Expense summary by category

`GET /transactions/summary/by-category` requires `groupBy`, `from`, and `to`.
Use real dates in `YYYY-MM-DD` format and pass `from` on or before `to`.
Invalid parameters return `400`.

The report uses `transactionDate` in `America/Bogota`. It includes both dates
in the range and sums only completed expenses from the authenticated user's
accounts. A partial period includes only expenses within the requested range.
Weeks start on Monday and use the ISO week-numbering year.

The response is an array of `period`, `categoryId`, `categoryName`, `currency`,
and `totalAmount`. The total is a decimal string. COP, USD, and unknown
currencies are grouped separately. Rows are ordered by period descending,
then category ID and currency ascending with unknown currencies last.
An empty report returns `200 OK` with `[]`.

| `groupBy` | Example `period` | Example query string |
| --------- | ---------------- | -------------------- |
| `day` | `2026-12-04` | `?groupBy=day&from=2026-12-01&to=2026-12-04` |
| `week` | `2026-W01` | `?groupBy=week&from=2025-12-29&to=2026-01-04` |
| `month` | `2026-12` | `?groupBy=month&from=2026-10-01&to=2026-12-31` |
| `year` | `2026` | `?groupBy=year&from=2025-01-01&to=2026-12-31` |

#### Verify in Postman

1. Call `POST /auth/login` and set the returned `accessToken` as the Bearer Token.
2. Use `GET /accounts` and `GET /categories` to obtain IDs and replace the example UUIDs.
3. Send the JSON examples to the corresponding POST routes and check `currency`
   in the responses. Use `GET /accounts` again to check the balances.
4. Repeat with a different currency to check the currency error. For the
   insufficient-funds case, use matching currencies and send an expense or
   transfer larger than the origin balance.
5. Use `GET /transactions` to find a movement ID and confirm that the detail
   route returns that movement. Reverse it and verify its status and the
   affected balances. Repeating the reversal should return `409`.
6. Run the expense summary with one of the query strings above and compare
   the totals before and after reversing an expense in the selected range.

### Budgets

| Method | Endpoint | Behavior |
| ------ | -------- | -------- |
| POST | `/budgets` | Create a monthly budget and return `201 Created` |
| GET | `/budgets?month=YYYY-MM` | List the user's budgets and spending progress for the month |
| PATCH | `/budgets/:id` | Update a budget's limit and return `200 OK` |

All routes require a bearer token and use the authenticated user. Each
response includes `categoryId`, `categoryName`, and a string `limitAmount`.

#### Create a budget

Choose an active expense category from the system or the authenticated
user's categories. Use a valid `YYYY-MM` month, `COP` or `USD`, and a positive
numeric `limitAmount` with at most two decimal places.

```json
{
  "categoryId": "22222222-2222-4222-8222-222222222222",
  "month": "2026-12",
  "currency": "COP",
  "limitAmount": 250000
}
```

Creating a second budget for the same user, category, month, and currency
returns `409 Budget already exists`. Separate COP and USD budgets are allowed.
An invalid body returns `400`. An unavailable or ineligible expense category
returns `404`.

#### List monthly progress

Pass a valid month, for example `GET /budgets?month=2026-12`. An invalid or
missing month returns `400`. A month without budgets returns `200 OK` with `[]`.

For each budget, the list includes these fields.

| Field | Meaning |
| ----- | ------- |
| `spentAmount` | String total of completed expenses in the budget's category and currency, across the user's accounts. It is `"0"` when there are no matching expenses. |
| `remainingAmount` | String difference between the limit and the amount spent. It can be negative. |
| `isOverBudget` | True only when spending exceeds the limit. Spending exactly the limit leaves `"0"` remaining. |

The calculation uses `transactionDate` in `America/Bogota`, from the start
of the selected month up to the start of the next month, exclusive.
It excludes income, transfers, reversed expenses, and movements with unknown
currency.

#### Edit the limit in Postman

1. Set the Bearer Token from `POST /auth/login` and copy a budget UUID from
   the monthly list.
2. Send `PATCH /budgets/<uuid>` with a JSON body such as
   `{"limitAmount": 150000}`. The response includes
   `"limitAmount": "150000"` and the category name.
3. Fetch the monthly list again to see the recalculated progress. Lowering the
   limit below existing spending returns a negative `remainingAmount` and
   `isOverBudget: true` in the list.

The PATCH body accepts only `limitAmount`, with the same validation as
creation. An invalid UUID, empty body, invalid amount, or extra field returns
`400`. A missing budget or one owned by another user returns
`404 Budget not found`.

### Subscriptions

| Method | Endpoint | Behavior |
| ------ | -------- | -------- |
| POST | `/subscriptions` | Create an active subscription |
| GET | `/subscriptions` | List the user's subscriptions, ordered by stored next charge date |
| PATCH | `/subscriptions/:id` | Edit the name, amount, or next charge date |
| PATCH | `/subscriptions/:id/deactivate` | Start a pause |
| PATCH | `/subscriptions/:id/activate` | End a pause |
| POST | `/subscriptions/:id/charges/confirm` | Confirm a scheduled charge and record its expense |

All routes require a Bearer token. To create a subscription, send `name`,
`amount`, `currency` (`COP` or `USD`), `frequency` (`monthly` or `yearly`),
`nextChargeDate` (`YYYY-MM-DD`), `accountId`, and `categoryId`. The amount
must be positive with up to two decimal places. Use an active account you
own in the same currency and an active expense category you own or that is
provided by the system. Subscription responses include `accountName` and
`categoryName`, and return `amount` as a decimal string.

Names are unique per user after trimming and ignoring case. A duplicate
returns `409 Subscription already exists`. The unique-index migration
stops if it finds existing duplicates. Activation and deactivation take
no body and preserve the stored next charge date.

#### Confirm a charge in Postman

Send `POST /subscriptions/:id/charges/confirm` with a Bearer token and the
subscription UUID. Send the scheduled date of the cycle and optionally the
UUID of a different active account you own in the same currency.

```json
{
  "scheduledDate": "2026-02-28"
}
```

To debit a different account for this cycle, include its UUID.

```json
{
  "scheduledDate": "2026-02-28",
  "accountId": "11111111-1111-4111-8111-111111111111"
}
```

Use a date from `pendingChargeDates` and replace the example account UUID
with yours. After confirmation, check `GET /transactions/:id` with the
returned `transactionId` to verify the account used. Repeat the request with
a different account UUID to verify that the original receipt is returned.

The cycle must be due today or overdue in `America/Bogota`. Confirmation uses
the subscription's category, amount, and currency to record an expense.
The selected account is debited. If `accountId` is omitted, the subscription's
usual account is used. Choosing another account leaves the usual account
setting unchanged. The expense date is the confirmation time.
A successful response returns `200 OK` with `subscriptionId`, `scheduledDate`,
`confirmedAt`, `transactionId`, and the `accountId` that was debited. Retrying
the same cycle returns the original receipt, even with a different account
or after deactivation.

An invalid UUID or date, a future cycle, or a cycle outside the pending
schedule returns `400`. An insufficient balance returns
`400 Insufficient funds`, leaving the cycle pending without trying another
account. An unconfirmed cycle on an inactive subscription
returns `409`. A missing or inaccessible subscription returns `404`.

`GET /subscriptions` includes `pendingChargeDates` in chronological order
and `projectedNextChargeDate` for the next unconfirmed occurrence today or
later. The stored `nextChargeDate` remains the recurrence reference. A pause
excludes cycles from the deactivation date up to the reactivation date,
exclusive, using Bogotá calendar dates. Inactive subscriptions remain in
the list with their projection and any outstanding dates from before the
pause. For subscriptions already inactive at migration time, earlier pause
dates are unknown, so their pre-reactivation cycles are excluded from
pending dates.

To run the charge integration suite, set
`SUBSCRIPTION_CHARGES_TEST_DATABASE_URL` to an empty, disposable PostgreSQL
database named `subscription_charge_test` and run
`npm test -- --runInBand subscription-charges.postgres`. The suite applies the
migrations to that disposable database and exercises concurrent confirmations
and rollback when saving a receipt fails.

## Authentication

For a one-hour token in local development, set `JWT_ACCESS_EXPIRES_IN=3600`
in `finance_app_be/.env`. The current JWT configuration expects seconds.
Stop the backend, restart it with `npm run start:dev`, and call
`POST /auth/login` to obtain a new token. Tokens already issued keep
their original expiration.

Protected endpoints require an access token:

```text
Authorization: Bearer <access-token>
```

## Scripts

Start development mode:

```bash
npm run start:dev
```

Format the code:

```bash
npm run format
```

Run ESLint:

```bash
npm run lint
```

Build the project:

```bash
npm run build
```

Run the tests:

```bash
npm test
```

To include the PostgreSQL summary and budget progress tests, set
`TRANSACTIONS_SUMMARY_TEST_DATABASE_URL` to a disposable PostgreSQL database
before running `npm test -- --runInBand`. The tests use temporary tables.

Show migrations:

```bash
npm run migration:show
```

Run migrations:

```bash
npm run migration:run
```

Revert the last migration:

```bash
npm run migration:revert
```

Generate a migration:

```bash
npm run migration:generate -- src/database/migrations/MigrationName
```

## Database

The project uses TypeORM migrations.

The budget migration creates the `budgets` table and enforces uniqueness per
user, category, month, and currency. Budget progress is calculated at read time.

The transaction migrations create the `transactions` table, add the nullable
`currency` column, and create the `transactions_with_category` view. Existing
transactions keep `NULL` for currency because an account's current currency
may differ from its currency at the time of the transaction.

From `finance_app_be`, use `npm run migration:show` to inspect pending
migrations and `npm run migration:run` to apply them. On Windows PowerShell,
use `npm.cmd` in place of `npm` if PowerShell blocks `npm.ps1`.
`npm run migration:revert` reverts the latest applied migration. Reverting
the currency migration removes its stored values.

After applying the migrations, refresh the schema in TablePlus and open
`transactions_with_category`, or run the following query.

```sql
SELECT id, type, amount, currency, transaction_date, category_id, category_name
FROM transactions_with_category
ORDER BY transaction_date DESC;
```

The view reads the current category name with a `LEFT JOIN` on `category_id`.
Transfers appear with a `NULL` category name.

Schema synchronization is disabled:

```text
synchronize: false
```
