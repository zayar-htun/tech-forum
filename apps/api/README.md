# LegalForum API — Database & Migrations Guide

Backend: **NestJS** + **Prisma ORM** + **PostgreSQL**

All database tables (models) are defined in one file:

```
api/prisma/schema.prisma
```

You never write SQL migration files by hand. You change `schema.prisma`, and Prisma
creates the migration for you.

---

## 1. First-time setup

Run these in the `api` folder:

```bash
npm install                          # install packages
cp .env.example .env                 # create your settings file (Windows: copy .env.example .env)
```

Open `.env` and set your database connection:

```
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/legal_forum"
```

Create the database `legal_forum` in PostgreSQL (pgAdmin, or `psql -U postgres -c "CREATE DATABASE legal_forum;"`), then:

```bash
npx prisma migrate dev --name init   # creates all tables
npx prisma generate                  # creates the Prisma client (src/generated/prisma)
npm run dev                          # start the API on http://localhost:4000/api
```

---

## 2. ⭐ When you change a model — do this every time

```
 1. Edit prisma/schema.prisma
            │
 2. npx prisma migrate dev --name what_you_changed
            │      → creates prisma/migrations/<date>_what_you_changed/migration.sql
            │      → applies it to your database
            │
 3. npx prisma generate
            │      → updates the TypeScript types
            │
 4. If you added a new model or enum → add it to src/models/index.ts (and enums.ts)
            │
 5. Update the code that uses it (services, DTOs) → npm run dev to check
            │
 6. Commit schema.prisma AND the new migrations folder to git
```

### Name your migrations clearly

| ✅ Good | ❌ Bad |
|---|---|
| `add_whatsapp_to_users` | `update` |
| `create_bookings_table` | `fix` |
| `add_featured_flag_to_ads` | `test2` |

---

## 3. Common changes — with examples

### ➕ Add a new field (column)

```prisma
model User {
  // ...
  whatsappNumber String?        // optional field: safe, no extra steps
}
```

```bash
npx prisma migrate dev --name add_whatsapp_to_users
npx prisma generate
```

> **Required field on a table that already has rows?** Give it a default, otherwise the
> migration fails because existing rows have no value:
> ```prisma
> isPremium Boolean @default(false)
> ```

### ➕ Add a new model (table)

```prisma
model Booking {
  id          String   @id @default(uuid())
  lawyerId    String
  lawyer      User     @relation("LawyerBookings", fields: [lawyerId], references: [id])
  clientId    String
  client      User     @relation("ClientBookings", fields: [clientId], references: [id])
  scheduledAt DateTime
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@map("bookings")
}

// and the other side of the relations inside model User:
//   lawyerBookings Booking[] @relation("LawyerBookings")
//   clientBookings Booking[] @relation("ClientBookings")
```

```bash
npx prisma migrate dev --name create_bookings_table
npx prisma generate
```

Then add `Booking` to the export list in `src/models/index.ts`.

> Tip: run `npx prisma format` — it fixes indentation and tells you if a relation is missing its other side.

### ➕ Add a value to an enum

```prisma
enum Role {
  user
  lawyer
  moderator
  admin
  advertiser
  paralegal     // new
}
```

```bash
npx prisma migrate dev --name add_paralegal_role
npx prisma generate
```

New enums also go in `src/models/enums.ts` (import + `Object.values(...)` list).

### ✏️ Rename a field — ⚠️ careful, can lose data

Prisma sees a rename as **"delete old column + create new column"**, which **deletes the data**.
Do it like this instead:

```bash
# 1. change the name in schema.prisma, then create the migration WITHOUT running it
npx prisma migrate dev --name rename_city_to_emirate --create-only
```

```sql
-- 2. open the new migration.sql and replace the DROP/ADD lines with:
ALTER TABLE "users" RENAME COLUMN "city" TO "emirate";
```

```bash
# 3. now apply it
npx prisma migrate dev
npx prisma generate
```

### ✏️ Change a field's type (e.g. `Int` → `Decimal`)

Same as rename: use `--create-only`, check the SQL, and if needed write a safe conversion, e.g.:

```sql
ALTER TABLE "lawyer_profiles" ALTER COLUMN "yearsExperience" TYPE DECIMAL(4,1) USING "yearsExperience"::DECIMAL(4,1);
```

### ❌ Remove a field or model

Just delete it from `schema.prisma` and migrate. **The data in it is deleted permanently.**
Prisma will warn you — read the warning before answering "yes".

### ⚡ Add an index (faster searches)

```prisma
model Question {
  // ...
  @@index([jurisdiction])
}
```

```bash
npx prisma migrate dev --name index_questions_jurisdiction
```

---

## 4. Command cheat sheet

Run in the `api` folder.

| Command | What it does | Where |
|---|---|---|
| `npx prisma migrate dev --name x` | Create a migration from your schema changes and apply it | Your computer |
| `npx prisma migrate dev --name x --create-only` | Create the migration file only, so you can review/edit the SQL | Your computer |
| `npx prisma migrate dev` | Apply migrations you created with `--create-only` | Your computer |
| `npx prisma generate` | Update TypeScript types after any schema change | Anywhere |
| `npx prisma migrate status` | Show which migrations are applied / pending | Anywhere |
| `npx prisma migrate deploy` | Apply pending migrations — **never creates new ones, never resets** | **Live server** |
| `npx prisma migrate reset` | ⚠️ Delete ALL data, recreate DB, re-run all migrations | Your computer only |
| `npx prisma format` | Format schema.prisma and check for mistakes | Anywhere |
| `npx prisma validate` | Check schema.prisma for errors | Anywhere |
| `npx prisma studio` | Open a visual editor for your data in the browser | Your computer |

Short versions from `package.json`: `npm run db:migrate`, `npm run db:generate`,
`npm run db:deploy`, `npm run db:studio`, `npm run db:reset`.

---

## 5. Deploying to the live server

```bash
git pull
npm install
npx prisma generate
npx prisma migrate deploy     # applies only the new migrations
npm run build
npm run start
```

**Before every deploy: back up the production database.**
**Never run `migrate dev` or `migrate reset` on the live server.**

---

## 6. Working in a team

- After you `git pull` and see new folders in `prisma/migrations/`, run:
  ```bash
  npx prisma migrate dev     # applies teammates' migrations to your local DB
  npx prisma generate
  ```
- Two people changed the schema at the same time? The second person pulls first, then runs
  `migrate dev` again — Prisma creates a fresh migration on top.

---

## 7. Golden rules

1. ✅ Always change tables through `schema.prisma` + a migration — **never edit tables directly** in pgAdmin.
2. ✅ Commit the `prisma/migrations` folder to git.
3. ❌ **Never edit or delete a migration that has already been applied** (locally or on the server). Make a new one.
4. ✅ Use `--create-only` for renames and type changes, and read the SQL.
5. ✅ Run `npx prisma generate` after every schema change.
6. ✅ Back up production before `migrate deploy`.

---

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| `Cannot find module '../generated/prisma/client'` | Run `npx prisma generate` |
| `The table public.xxx does not exist` (P2021) | Migrations not applied: `npx prisma migrate dev` |
| `password authentication failed` | Wrong password in `DATABASE_URL` in `.env` |
| `database "legal_forum" does not exist` | Create the database in PostgreSQL first |
| `ECONNREFUSED 127.0.0.1:5432` | PostgreSQL is not running — start the service |
| `Drift detected` / Prisma asks to reset | The database was changed outside of migrations. **Local:** OK to reset (deletes data). **Server:** stop and ask — never reset production. |
| `Added the required column ... without a default value` | Add `@default(...)` or make the field optional (`String?`) |
| A migration failed halfway | Fix the problem, then `npx prisma migrate resolve --rolled-back <migration_name>` and run again |
| Editor still shows red errors after generate | VS Code: Ctrl+Shift+P → "TypeScript: Restart TS Server" |

---

## 9. Sign-in: Email code (Amazon SES) + Google

There are no passwords. People sign up / log in with:

1. **Google** — the official Google button on the website
2. **Email code (OTP)** — enter email → get a 6-digit code → enter it

### API endpoints

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/auth/otp/request` | `{ email }` | `{ sent, expiresInSeconds, resendInSeconds }` |
| POST | `/api/auth/otp/verify` | `{ email, code, mode: "signup" \| "login", name?, role? }` | `{ token, user, isNewUser }` |
| POST | `/api/auth/google` | `{ credential, role? }` | `{ token, user, isNewUser }` |
| GET | `/api/auth/me` | — (Bearer token) | current user |

### OTP rules (change them at the top of `src/auth/otp.service.ts`)

| Rule | Value |
|---|---|
| Code length | 6 digits |
| Expires after | 5 minutes |
| Wrong attempts before the code is blocked | 5 |
| Wait before requesting another code | 60 seconds |
| Max codes per email per hour | 5 |
| Max code requests per IP | 5 per minute |

Codes are stored **hashed** (never in plain text) and can be used **only once**.
If someone signs up with email and later uses Google with the same email, it's the **same account**.

### Development (no AWS needed)

Leave `EMAIL_PROVIDER="console"` in `.env`. Codes are **printed in the API terminal**:

```
----- EMAIL to ahmed@example.com -----
Subject: 482913 is your LegalForum code
```

### Set up Amazon SES (real emails)

1. **AWS Console → Amazon SES.** Pick a region (top right), e.g. **Middle East (UAE) `me-central-1`**.
   Use the same region in `AWS_REGION`.
2. **Verify who you send from:** SES → *Identities* → *Create identity*
   - **Domain** (recommended), e.g. `yourdomain.com` → add the DKIM CNAME records SES shows you to your DNS.
   - or a single **email address** → click the link SES emails you.
3. **Leave the sandbox:** new accounts can only send to *verified* addresses (good for testing).
   For real users: SES → *Account dashboard* → **Request production access** (explain: "one-time sign-in codes
   for our website"). Approval usually takes about a day.
4. **Create an IAM user just for sending:** IAM → Users → Create user → attach a policy allowing only:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{ "Effect": "Allow", "Action": ["ses:SendEmail", "ses:SendRawEmail"], "Resource": "*" }]
   }
   ```
   Then *Security credentials* → **Create access key** → copy both keys.
5. **Fill in `.env`:**
   ```
   EMAIL_PROVIDER="ses"
   SES_FROM_EMAIL="LegalForum <no-reply@yourdomain.com>"
   SES_REGION="me-central-1"
   SES_ACCESS_KEY_ID="AKIA..."        # keys of the EMAIL IAM user
   SES_SECRET_ACCESS_KEY="..."
   ```
6. Restart the API and sign up with your own email.

> **Better delivery (less spam folder):** with a verified domain, also add an SPF record that includes
> `amazonses.com` and a DMARC record. SES shows the exact values under your domain identity.
>
> **On an AWS server (EC2/ECS)?** Don't use access keys — give the server an IAM role with the policy above
> and leave `SES_ACCESS_KEY_ID`/`SES_SECRET_ACCESS_KEY` empty.
>
> **Two IAM users:** email uses `SES_ACCESS_KEY_ID`/`SES_SECRET_ACCESS_KEY`, uploads use
> `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY`. If a pair is empty, the API falls back to the standard
> `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` or the server's IAM role.

### Set up Google sign-in

1. Go to **Google Cloud Console** (console.cloud.google.com) → create a project (e.g. "LegalForum").
2. **Google Auth Platform** (or *APIs & Services → OAuth consent screen*): fill in app name, support email,
   choose **External** audience. Add your logo / privacy policy link before going live.
3. **Clients → Create client → Web application.**
   Under **Authorized JavaScript origins** add:
   - `http://localhost`
   - `http://localhost:3000`
   - `https://yourdomain.com` (when live)

   No redirect URI is needed (the button uses a popup). No client secret is needed.
4. Copy the **Client ID** (ends with `.apps.googleusercontent.com`) into **both**:
   - API `.env` → `GOOGLE_CLIENT_ID="..."`
   - Website `.env.local` → `NEXT_PUBLIC_GOOGLE_CLIENT_ID=...`
5. Restart both apps. The "Sign up with Google" button appears on `/register` and `/login`.

### Making yourself admin

Sign up normally, then run `npx prisma studio`, open **User**, change your `role` to `admin`, save, and log in again.

---

## 10. Images and videos on questions (Amazon S3)

People can attach up to **5 photos or videos** to a question.

| Type | Formats | Max size |
|---|---|---|
| Images | JPG, PNG, WebP, GIF | 10 MB |
| Videos | MP4, WebM, MOV | 100 MB |

Change the limits in `src/storage/media-rules.ts` (and the same numbers in the website's `MediaUploader.tsx`).

### How an upload works

```
Browser ──1. POST /api/uploads/presign {contentType, size}──► API
        ◄──── signed upload link + key ───────────────────────
Browser ──2. PUT file ──────────────────────────────────────► S3   (the file never goes through the API)
Browser ──3. POST /api/questions {…, media: [{key}]} ───────► API  checks the file is in S3, the right type,
                                                                     the right size and belongs to this user
```

The signed link only works for **10 minutes**, for **that exact file type and size**, under the user's own folder
(`media/<userId>/…`). A file can only be attached to one post.

### Development (no AWS needed)

`STORAGE_DRIVER="local"` (the default) saves files in `api/uploads/` and serves them at
`http://localhost:4000/uploads/…`. Same flow, same code in the website.

### Set up Amazon S3

1. **Create a bucket.** S3 → *Create bucket*, e.g. `legalforum-media`, region **Middle East (UAE) me-central-1**.
2. **CORS** (so the browser may upload). Bucket → *Permissions* → *CORS* → paste, with your real domain:
   ```json
   [
     {
       "AllowedOrigins": ["http://localhost:3000", "https://yourdomain.com"],
       "AllowedMethods": ["PUT", "GET", "HEAD"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3000
     }
   ]
   ```
3. **Let people view the files.** Pick one:
   - **CloudFront (recommended):** CloudFront → *Create distribution* → origin = your bucket → *Origin access control*
     (keeps the bucket private). Put the CloudFront address in `S3_PUBLIC_URL`, e.g. `https://d123abc.cloudfront.net`.
   - **Public bucket folder (simplest):** Bucket → *Permissions* → turn off "Block public access" for bucket policies,
     then add this policy (only the `media/` folder becomes readable):
     ```json
     {
       "Version": "2012-10-17",
       "Statement": [{
         "Effect": "Allow", "Principal": "*", "Action": "s3:GetObject",
         "Resource": "arn:aws:s3:::legalforum-media/media/*"
       }]
     }
     ```
4. **Create a separate IAM user for S3** (IAM → Users → Create user, e.g. `legalforum-s3`) with only this policy,
   then *Security credentials* → **Create access key**:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Action": ["s3:PutObject", "s3:GetObject"],
       "Resource": "arn:aws:s3:::legalforum-media/media/*"
     }]
   }
   ```
   (`GetObject` is needed so the API can check an upload exists before attaching it.)
5. **Fill in `.env`** and restart the API:
   ```
   STORAGE_DRIVER="s3"
   S3_BUCKET="legalforum-media"
   S3_REGION="me-central-1"
   S3_PUBLIC_URL="https://d123abc.cloudfront.net"   # or leave empty when using the public bucket folder
   S3_ACCESS_KEY_ID="AKIA..."        # keys of the S3 IAM user (not the email user)
   S3_SECRET_ACCESS_KEY="..."
   ```
   On startup the API prints: `Uploads go to S3 bucket "legalforum-media" (me-central-1)`.

> **Files that were uploaded but never posted** (someone picked a photo and then left) stay in the bucket.
> Clean them up later with an S3 *Lifecycle rule* or a small scheduled job that deletes keys not found in the `media` table.

> **Privacy:** attachments are public, like the questions. The Ask page tells people to cover names and ID numbers
> before uploading.

---

## Project structure (API)

```
api/
├── prisma/
│   ├── schema.prisma        ★ all tables / models
│   └── migrations/          created by Prisma — commit to git, never edit old ones
├── prisma.config.ts         Prisma settings
├── .env                     your secrets (NOT in git)
├── .env.example             template for .env
└── src/
    ├── generated/prisma/    auto-generated client (NOT in git) — run `npx prisma generate`
    ├── models/              lists every model + enum: import { User } from '../models'
    ├── database/            PrismaService (inject it to query the database)
    ├── auth/                email OTP + Google sign-in, JWT, roles, rate limits
    ├── mail/                Amazon SES email sending + email templates
    ├── storage/             image/video uploads: S3 or local folder, signed upload links
    ├── users/               admin: approve lawyers
    ├── categories/          practice areas
    └── questions/           questions, answers, votes
```

## 11. Stripe payments (advertiser top-ups)

Advertisers add money to their prepaid ad balance in **Ads Manager → Billing**. They pay on Stripe's
secure page; Stripe creates a **tax invoice** (company name, address, UAE TRN, 5% VAT) and emails it.

**1. Keys** — Stripe Dashboard → Developers → API keys → copy the **Secret key** into `.env`:
```
STRIPE_SECRET_KEY="sk_test_..."     # sk_live_... for real money
```

**2. Webhook** (this is how the balance gets updated):
- **On your computer:** install the Stripe CLI, then run
  `stripe listen --forward-to localhost:4000/api/payments/stripe/webhook`
  and copy the `whsec_...` it prints into `STRIPE_WEBHOOK_SECRET`.
- **On the server:** Stripe Dashboard → Developers → Webhooks → Add endpoint
  `https://api.yourdomain.com/api/payments/stripe/webhook` with the events
  `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `checkout.session.async_payment_failed`, `checkout.session.expired`,
  `invoice.finalized`, `invoice.paid`, `invoice.payment_failed`,
  `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
  → copy its **Signing secret** into `STRIPE_WEBHOOK_SECRET`.

**3. Invoice settings in the Stripe Dashboard (one time):**
- Settings → Business → **Public details**: company name, address.
- Settings → Business → **Tax details**: add **your own UAE TRN**, so it prints on every invoice.
- Settings → Billing → **Invoices**: invoice number prefix, footer, logo.
- Settings → **Customer emails**: turn on **Successful payments** (this emails the invoice/receipt).

**4. Test card:** `4242 4242 4242 4242`, any future date, any CVC.

The money is added **once** per payment, even if Stripe sends the webhook twice.

### Monthly ad plans (default: `ADS_BILLING="plans"`)

The API runs the whole billing; **Stripe only charges cards** (no Stripe Checkout pages, no Stripe
subscriptions, no Stripe invoices).

- **Cards:** advertisers add cards on your own Billing page. The card field is Stripe's (Stripe Elements),
  so card numbers never touch your server; the API only keeps the card id. Set
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (pk_test_… / pk_live_…) in `apps/ads/.env.local`.
- **Paying:** choosing a plan charges the saved card at once. If the bank wants 3-D Secure, a pop-up
  appears on the page.
- **Invoices:** when a payment succeeds the API numbers the invoice (INV-2026-00001, no gaps), makes the
  PDF (UAE tax invoice: your company + TRN, the buyer's TRN, 5% VAT) and emails it through Amazon SES.
  Set `SELLER_*` in `.env`.
- **Renewals:** every 15 minutes the API looks for plans due and charges the saved card. Failed → ads pause
  ("past due"), the advertiser is notified, and the API retries on days 2, 5 and 7; then the plan ends.
- **Upgrades** charge the difference for the rest of the month now; **downgrades** start at the next renewal.
- **Cancel:** ads run until the end of the paid month.
- **Admin:** forum `/admin` → **Billing**: all subscriptions (cancel, extend free days, change plan,
  retry payment) and all invoices (PDF, resend, void, credit note with card refund).
- Prices and limits: `/admin` → **Ad plans**.
- Webhook: only `payment_intent.succeeded` is needed for plans (a safety net if the page closes mid-payment).
