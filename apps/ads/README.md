# LegalForum Ads Manager (apps/ads)

A separate website for **advertisers** (like ads.quora.com). Runs on **port 3001**
(in production e.g. `https://ads.yourdomain.com`). It uses the same API as the forum.

## What companies do here

1. **Create an Ads account** — email code or Google (same accounts as the forum).
2. **Apply** — company, trade licence, contact person, billing, plans.
   → The sales team gets an email and calls them.
3. **Wait for approval** — page shows "Application received". Your team approves on the forum's `/admin` page.
4. **Ads Manager dashboard** — balance, campaigns, company details. *(Top-ups and campaigns come next.)*

## Run it

```bash
cp .env.example .env.local      # Windows: copy .env.example .env.local
npm install                      # from the main legal-forum folder
npm run dev                      # http://localhost:3001
```

From the main folder, `npm run dev` starts **all three**: API (4000), forum (3000), Ads Manager (3001).

## The advertising switch

| Where | Setting | Effect when not `true` |
|---|---|---|
| API `.env` | `ADS_ENABLED="true"` | All `/api/advertisers/...` endpoints answer 404 "Advertising is turned off" |
| Forum `.env.local` | `NEXT_PUBLIC_ADS_ENABLED=true` | The "Advertise" link is hidden; admin page shows only Lawyers |
| — | — | This app shows "Advertising is paused" |

Restart the app after changing `.env` / `.env.local` (Next.js reads `NEXT_PUBLIC_…` values at start/build time).

Also set in the API `.env`: `ADS_ORIGIN="http://localhost:3001"` (allows this app to call the API, and ad
notifications link here).

## Google sign-in

Use the same Client ID as the forum, and in Google Cloud → your OAuth client → **Authorized JavaScript origins**
add `http://localhost:3001` and later `https://ads.yourdomain.com`.

## Files

```
src/
├── app/
│   ├── layout.tsx        header (LegalForum Ads) + footer
│   ├── page.tsx          home: landing / application status / dashboard
│   ├── login/page.tsx
│   ├── register/page.tsx
│   └── globals.css       same design as the forum + a few Ads styles at the bottom
├── components/
│   ├── AdsHeader.tsx
│   ├── ApplyForm.tsx     the advertiser application
│   ├── AuthForm.tsx      email code + Google
│   ├── GoogleButton.tsx
│   └── ui.tsx            shared building blocks (copy of the forum's)
└── lib/                  api(), useAuth(), types, formatting
```

> Login is separate from the forum (different website), so people log in once on each.
