# LegalForum — starter app

A simple, reusable legal Q&A forum: **Next.js** frontend and **NestJS** backend, all in TypeScript.

## What works

- Sign up and log in (JWT), with roles: **user**, **lawyer** and **admin**
- Lawyers sign up as *pending*; an admin approves them and they get a **✓ Verified Lawyer** badge
- Ask questions with a practice area, jurisdiction and an **anonymous** option
- Answer, upvote/downvote, and **mark the best answer** (asker only)
- Browse by category, search, and sort by newest, top voted or unanswered
- Server-rendered question pages with their own page titles (good for Google)
- Legal disclaimer on lawyer answers and in the footer
- Works on mobile; the CSS uses logical properties, so Arabic (RTL) is easy to add later

## Run it

Requires **Node.js 20+** and **PostgreSQL** (installed locally, or a free hosted database from Supabase or Neon).

```bash
# 1. Install packages (also generates the Prisma client)
npm install

# 2. Create the API settings file, then put your database URL in it
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

# 3. Create the database tables (first time, and after every schema change)
npm run db:migrate -w apps/api -- --name init

# 4. Start website + API
npm run dev
```

- Website: http://localhost:3000
- API: http://localhost:4000/api
- See and edit data in the browser: `npm run db:studio -w apps/api`

The database starts empty. Sign up on the website, then make yourself admin with `npm run db:studio -w apps/api` (set your user's role to `admin`). Add categories there too.

### Database commands (run from the main folder)

| Command | What it does |
|---|---|
| `npm run db:migrate -w apps/api -- --name <change>` | After editing `schema.prisma`: creates a migration and updates your database |
| `npm run db:studio -w apps/api` | Visual database browser |
| `npm run db:generate -w apps/api` | Regenerate the Prisma client (runs automatically on install) |
| `npm run db:deploy -w apps/api` | Apply migrations on the production server |
| `npm run db:reset -w apps/api` | Drop everything and re-run all migrations |

## Project structure

```
legal-forum/
├── apps/
│   ├── api/                 NestJS backend
│   │   ├── prisma/
│   │   │   ├── schema.prisma        ★ ALL database tables are defined here
│   │   │   ├── migrations/          created by `db:migrate`, commit these to git
│   │   ├── prisma.config.ts
│   │   ├── .env                     your settings (copy from .env.example)
│   │   └── src/
│   │       ├── main.ts              app setup (CORS, validation, /api prefix)
│   │       ├── models/              one place that lists all models + enums
│   │       ├── database/            PrismaService (database client), public-user helpers
│   │       └── generated/           Prisma client (auto-generated, not in git)
│   │       ├── auth/                register/login, JWT, AuthGuard, @Roles, @CurrentUser
│   │       ├── users/               admin: pending lawyers, verify lawyer
│   │       ├── categories/          practice areas
│   │       └── questions/           questions, answers, votes, best answer
│   └── web/                 Next.js frontend
│       └── src/
│           ├── app/                 pages: /, /questions/[id], /ask, /login, /register
│           ├── components/
│           │   ├── ui.tsx           reusable Button, Card, Badge, Field, Input, UserTag, Disclaimer…
│           │   ├── Header.tsx
│           │   ├── QuestionCard.tsx
│           │   ├── QuestionThread.tsx
│           │   ├── VoteButtons.tsx
│           │   └── AuthForm.tsx
│           └── lib/
│               ├── api.ts           one fetch helper for every API call
│               ├── auth-context.tsx useAuth() hook: user, token, login, register, logout
│               ├── types.ts         API response types
│               └── format.ts
└── package.json             npm workspaces; `npm run dev` starts both apps
```

## Database models

All tables are defined in **`apps/api/prisma/schema.prisma`** (Prisma ORM, PostgreSQL).

```
User ─┬─ LawyerProfile          (role = lawyer)
      └─ AdvertiserProfile ── AdCampaign ── Ad ── AdEvent
Category ── Question ── Answer
               │           │
         QuestionVote  AnswerVote
```

`apps/api/src/models/index.ts` lists every model and enum, so code imports them from one place:

```ts
import { User, Question, Role, AD_PLACEMENTS } from '../models';
```

**To add or change a field:** edit `schema.prisma`, then run `npm run db:migrate -w apps/api -- --name describe_change`.

## API endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | /api/auth/register | – | Create account (`role`: user or lawyer) |
| POST | /api/auth/login | – | Returns `{ token, user }` |
| GET | /api/auth/me | ✓ | Current user |
| GET | /api/categories | – | Practice areas with counts |
| GET | /api/questions?category=&q=&sort=&page= | – | List, 20 per page (sort: newest, top, unanswered) |
| GET | /api/questions/:id | – | Question with answers |
| GET | /api/questions/:id/viewer | ✓ | My votes and whether I'm the asker |
| POST | /api/questions | ✓ | Ask |
| POST | /api/questions/:id/answers | ✓ | Answer |
| POST | /api/questions/:id/vote | ✓ | `{ value: 1 \| -1 \| 0 }` |
| POST | /api/answers/:id/vote | ✓ | `{ value: 1 \| -1 \| 0 }` |
| POST | /api/answers/:id/accept | ✓ asker | Toggle best answer |
| GET | /api/users/pending-lawyers | ✓ admin | Lawyers waiting for approval |
| PATCH | /api/users/:id/verify | ✓ admin | Approve a lawyer |

## How to reuse and extend

- **Rebrand:** change the colours and fonts in the `:root` block at the top of `apps/web/src/app/globals.css`.
- **New page:** add a folder in `apps/web/src/app/` and build it from the components in `components/ui.tsx`.
- **New backend feature:** copy the `categories` module (controller + module), register it in `app.module.ts`, and protect routes with `@UseGuards(AuthGuard)` and `@Roles('admin')`.
- **Database access:** inject `PrismaService` in any service: `constructor(private prisma: PrismaService) {}` then `this.prisma.question.findMany(...)`.

## Before going live

- [ ] Set `JWT_SECRET` (API) and `NEXT_PUBLIC_API_URL` / `API_URL` (web); see `apps/web/.env.example`
- [ ] Set `WEB_ORIGIN` on the API to your real domain (CORS)
- [ ] Run `db:deploy` on the server to apply migrations
- [ ] Add rate limiting (`@nestjs/throttler`) and CAPTCHA on sign-up
- [ ] Add the admin screen in the frontend (the API already exists), plus report/flag
- [ ] Email verification and password reset
- [ ] Lawyer licence document upload (S3 or R2)
- [ ] Have a lawyer review your Terms, Privacy Policy and disclaimer (UAE PDPL)
