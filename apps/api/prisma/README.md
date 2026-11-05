# Tech forum body schema and database setup

## Dynamic post bodies

`Question` and `Answer` (including replies) have an optional `bodyBlocks` JSONB
field. Its value is an ordered array, so authors can mix as many paragraphs and
code blocks as needed, within the API's eventual payload limits. Block order is
array order; separate position columns or code tables are unnecessary.

```json
[
  { "type": "paragraph", "text": "How do I fetch a user's profile?" },
  {
    "type": "code",
    "language": "typescript",
    "filename": "profile.ts",
    "code": "const response = await fetch('/api/profile');\nconst profile = await response.json();"
  },
  { "type": "paragraph", "text": "This is the response I expected:" },
  {
    "type": "code",
    "language": "json",
    "code": "{\n  \"name\": \"Alex\"\n}"
  },
  { "type": "paragraph", "text": "Should I handle errors differently?" }
]
```

Block contract for the API/editor implementation:

- Paragraph: `type: "paragraph"` and `text: string`.
- Code: `type: "code"`, `code: string`, optional `language: string` and optional
  `filename: string`. An omitted/unknown language renders as plain code. Language
  names are strings rather than a database enum, so new languages need no migration.
- Preserve code exactly, including indentation, tabs, blank lines and trailing
  newlines. A Copy button copies the block's `code` value directly. Escape code
  when rendering; never execute submitted code or render it as raw HTML.
- When blocks are supplied, validate their shape in the API and derive the existing
  `body` by joining paragraph `text` and code `code` values with two newlines. Save
  both fields in the same create/update operation. This keeps search, excerpts and
  older clients working without two independently editable versions of a post.
- `bodyBlocks = null` means a plain-text post using `body`. Reject an empty block
  array or an empty post. On an update that switches back to plain text, clear
  `bodyBlocks` to SQL NULL using `Prisma.DbNull`.

Prisma's `Json` type does not enforce this block contract in PostgreSQL. The API
validates it on question, answer and reply creation. Send `bodyBlocks` to
`POST /api/questions` or `POST /api/questions/:id/answers`; `body` is optional
when blocks are supplied and is derived server-side. Plain-text clients can keep
sending `body` alone. `GET /api/questions/:id` returns `bodyBlocks` alongside
`body` for the question and every answer/reply. Limits: 100 blocks and 50,000
characters total, including separators; question minimum 20, answer minimum 10,
reply minimum 2 non-padding characters. Code language is limited to 80 characters
and filename to 200. Empty blocks and unknown block fields are rejected.

The web app includes a block editor with reordering, per-block insertion/removal,
Write/Preview modes, language/filename inputs, and code Copy buttons. Code is
rendered as escaped text; spacing and newlines are preserved. Existing plain-text
posts render as before. There is no edit-post endpoint in this project yet.
Existing media models, attachment relations and upload behavior are unchanged.
All other existing fields and roles are retained.

## First migration into your new empty PostgreSQL database

Run these commands in PowerShell for the initial setup. The committed
`init_tech_forum` migration includes the complete schema, including media tables
and the body fields. If it is already applied, these API/UI changes need no new
schema migration.

1. Open the project folder:

   ```powershell
   Set-Location D:\Zay-Office\tech-forum
   ```

2. Edit the existing `apps/api/.env` and point `DATABASE_URL` at the empty database
   you created in pgAdmin. Use your actual database name, username and password:

   ```dotenv
   DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/tech_forum?schema=public"
   ```

   Percent-encode special characters in URL credentials (for example `@` becomes
   `%40`). If `.env` does not exist, first copy `apps/api/.env.example` to it.

3. Install dependencies if needed:

   ```powershell
   npm install
   ```

4. Validate the combined schema and create/apply the initial migration:

   ```powershell
   npx prisma validate --config apps/api/prisma.config.ts
   npm run db:migrate -w apps/api -- --name init_tech_forum
   ```

   The migrate script runs inside `apps/api`, where Prisma loads its `.env` and
   config. `prisma.config.ts` reads the whole `prisma` folder, including `models/`.
   PostgreSQL must be running. For local development, the database role needs
   permission to create Prisma's temporary shadow database (`CREATEDB`); the local
   `postgres` superuser normally has that permission.

5. Generate the client explicitly (Prisma 7 does not do this after migration):

   ```powershell
   npm run db:generate -w apps/api
   ```

6. Check migration status, then optionally open the data browser:

   ```powershell
   npm exec -w apps/api -- prisma migrate status
   npm run db:studio -w apps/api
   ```

7. Stop Studio when finished and start the application:

   ```powershell
   npm run dev
   ```

Commit the generated `apps/api/prisma/migrations/` folder. For later schema
changes, run `db:migrate` with a new descriptive name and regenerate the client.
On deployment, apply committed migrations using `npm run db:deploy -w apps/api`.

No reset or old-database baseline is needed for the new empty database. Do not run
the cloned demo seed for this setup: it still contains legal-forum data and deletes
existing records. The initial migration leaves tables empty; create users and
categories through the app or Studio.

Prisma references: [migrate dev](https://www.prisma.io/docs/cli/v7/migrate/dev),
[shadow databases](https://www.prisma.io/docs/orm/v7/prisma-migrate/understanding-prisma-migrate/shadow-database).
