# LegalForum — Website (Next.js)

The website people use. It talks to the API (`apps/api`) for all data.

## Run it

The API must be running first (http://localhost:4000/api).

```bash
cp .env.example .env.local     # Windows: copy .env.example .env.local
npm install
npm run dev                     # http://localhost:3000
```

`.env.local`:

| Setting | What it is |
|---|---|
| `NEXT_PUBLIC_API_URL` | API address used by the browser, e.g. `http://localhost:4000/api` |
| `API_URL` | API address used by the server when rendering pages (usually the same) |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google sign-in Client ID (same as `GOOGLE_CLIENT_ID` in the API). Empty = Google button shows "not configured". |

## Pages

| URL | File | What it does |
|---|---|---|
| `/` | `src/app/page.tsx` | Search box, topics, question list, sorting |
| `/questions/[id]` | `src/app/questions/[id]/page.tsx` + `src/components/QuestionThread.tsx` | Question, answers, votes, best answer, reply box |
| `/ask` | `src/app/ask/page.tsx` | Post a question (topic, location, details, anonymous switch) |
| `/register` | `src/app/register/page.tsx` + `src/components/AuthForm.tsx` | Sign up with Google or an email code |
| `/login` | `src/app/login/page.tsx` + `src/components/AuthForm.tsx` | Log in with Google or an email code |

## Folders

```
src/
├── app/                  pages (each folder = a URL)
│   ├── layout.tsx        header + footer around every page
│   └── globals.css       ALL styles. Colours and fonts are at the top (:root)
├── components/
│   ├── ui.tsx            reusable pieces: Button, Field, Input, Badge, UserTag…
│   ├── Header.tsx
│   ├── QuestionRow.tsx   one question in the list
│   ├── QuestionThread.tsx
│   ├── VoteButtons.tsx
│   ├── AuthForm.tsx      sign up + log in
│   └── GoogleButton.tsx
└── lib/
    ├── api.ts            every call to the API goes through api()
    ├── auth-context.tsx  useAuth(): user, token, requestOtp, verifyOtp, googleSignIn, logout
    ├── types.ts          shapes of the API data
    └── format.ts         "3 hours ago", initials
```

## Change the look

Edit the top of `src/app/globals.css`:

```css
--green: #0f4c42;   /* brand colour: buttons, links */
--paper: #f5f7f6;   /* page background */
--ink:   #15231f;   /* text */
```

The font is **Public Sans**, installed from npm (`@fontsource-variable/public-sans`), so it works without Google Fonts.
