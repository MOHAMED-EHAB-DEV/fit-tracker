# Development, testing and release

## Safety rules

- **Never point a development server, a test or a script at the production
  database.** The local `.env` may hold production values. Run the app only
  through `scripts/dev-local.mjs` (below), which replaces every secret.
- Do not run `next build` or `next dev` with a real `.env` for testing.
- Test packages stay in `devDependencies`.
- Data changes are lazy, per user and non-destructive: never a bulk migration or
  a delete job.
- Never print secret values; refer to environment variables by name.
- The repository is public: no plans with private details, reports, screenshots,
  personal data or machine paths in commits.
- Commits, pushes, PRs and merges happen only when the owner asks, each time.
  A push to `main` deploys the web app; a push that bumps `version.json` releases
  the Android app to every installed copy.

## Local setup

Requirements: Bun 1.4+, Node.js 20.9+ (22 recommended).

```bash
bun install
bun run dev:local        # http://localhost:3100
```

`dev:local` starts a throwaway in-memory MongoDB, seeds a small exercise library
and one demo admin (credentials are constants at the top of the script),
replaces every secret with a placeholder and writes its build to `.next-local`.
AI calls and photo uploads fail on purpose there, with a clear message.

```bash
bun run start:local                              # production build + next start, same setup
node scripts/dev-local.mjs --prod --no-build     # serve the last local production build
node scripts/dev-local.mjs --port=3101           # another port
```

Two dev-local servers on different ports share one `localhost` cookie but have
different in-memory users: a hot refresh on one signs you out of the other. Run
one at a time when testing sign-in flows.

## The checks

Run all six before calling a web change done:

| # | Check | Command |
| --- | --- | --- |
| 1 | Types | `node_modules/.bin/next typegen` then `node_modules/.bin/tsc --noEmit --incremental false -p .` |
| 2 | Lint | `node_modules/.bin/eslint .` |
| 3 | Design tokens | `node scripts/check-design-tokens.mjs --strict` |
| 4 | Tests | `node_modules/.bin/vitest run` |
| 5 | Build | `node_modules/.bin/next build` with the dummy environment from `.github/workflows/ci.yml` |
| 6 | Landing page | `node scripts/check-landing-html.mjs` (after a build) |

CI (`.github/workflows/ci.yml`) runs 1, 2, 3, 5 and 6 on every push and pull
request. Android changes are compiled and unit-tested by
`.github/workflows/android-compile.yml`; nothing native is built locally.

Then check the change in the browser against `dev-local`, at 390 × 844 in dark
and light, as a new account and again with data; desktop widths (1280) for
Today, Eat and Body.

## Tests

- `tests/` and `vitest.config.mts` are **gitignored**: the suite exists only in
  the main local checkout. A new worktree has no tests until they are copied in;
  copy new or changed tests back before removing a worktree.
- Tests run on an in-memory MongoDB (`mongodb-memory-server-core`); helpers in
  `tests/helpers/`, stubs in `tests/stubs/`.
- About 50 test files. Area prefixes: `workouts.*`, `cardio.*`, `tracks.*`,
  `training.*`, `guide.*`, `nutrition.*`, `planner.*`, `habits.*`, `admin.*`,
  `assistant.*`, `seo`, `ui-shell`.
- Known flaky: `tests/guide.progress.test.ts` sometimes fails with
  `E11000 duplicate key ... userId_1_dateString_1` because its `dailyLog` helper
  picks a random November day and two inserts can collide. Re-run the file before
  blaming a change; the fix is to give the two inserts fixed, different days.
- AI cannot run locally (placeholder keys): test AI code with recorded model
  outputs, good and broken.

## Environment variables

Listed with comments in `.env.example` and in the README. Required:
`MONGODB_URI`, `JWT_SECRET`, `APP_URL` (production, unless on Vercel). Optional:
`DATA_ENCRYPTION_KEY`, `GEMINI_API_KEY`, `AI_POWER_MODE`, Cloudinary keys,
Supabase keys, `IMAGE_PROXY_ALLOWED_HOSTS`, `RESEND_API_KEY` / `EMAIL_FROM`,
search-engine verification tokens.

## Releasing

### Web

Vercel deploys every push to `main` to production
(https://fit-tracker-ai-prod.vercel.app/). CI must be green. `vercel.json` pins
Bun 1.4. After a deploy that changes the landing page, ping IndexNow (command in
the README).

### Android

1. `bun run bump:patch` (or `:minor`, `:major`): updates `version.json`
   (`versionName`, `versionCode`).
2. Add a section at the top of `RELEASE_NOTES.md`. The installed app shows this
   whole file in its update dialog, so write for users.
3. Push to `main`. `.github/workflows/build-apk.yml` runs on changes to
   `FitTrackerAndroid/**`, `version.json` or `RELEASE_NOTES.md`; it builds the
   release variant, signs it with the private key from repository secrets and
   publishes GitHub release `v<versionName>`. It refuses to publish when the tag
   exists, the version code is not higher, or a signing secret is missing.
4. Every installed app offers the new release on its next start.

Signing setup: `FitTrackerAndroid/RELEASE_SIGNING.md`. Toolchain: JDK 17,
Gradle 8.5, AGP 8.2.2, compileSdk 34.

## Conventions

- Commit messages: Conventional Commits (`feat(area): ...`, `fix(area): ...`,
  `chore(release): bump version to vX.Y.Z`), sentence case after the colon,
  describing the user-visible effect.
- New API routes go through `route()`; new inputs get a zod schema in
  `lib/validation/`; new logic goes in `lib/<area>/` with tests.
- New UI uses tokens and `components/ui/` parts ([DESIGN-SYSTEM.md](DESIGN-SYSTEM.md)).
- A new user-facing feature usually gets a getting-started step
  (`lib/guide/steps.ts`).
- Code comments may cite a doc section (for example
  `docs/CARDIO.md, Phase 6`); keep those docs in the repository.
- `AGENTS.md` is rewritten by `next dev`; put project instructions in
  `CLAUDE.md` or these docs instead.

## Tooling quirks

- In the desktop app's built-in browser, a hidden pane never fires
  `requestAnimationFrame`, so full page loads can stay on the Suspense skeleton
  and CSS transitions freeze. Not an app bug: show the pane.
- `read_console_messages` in that browser is cumulative per tab: an old error
  stays listed after navigating.
- The built-in browser rejects service-worker script fetches, so PWA
  registration cannot be verified there.
