@AGENTS.md

# FitTracker

Personal fitness app (training, cardio, nutrition, habits, planner, body, AI
coach): Next.js 16 on Vercel, MongoDB, Gemini, plus an Android WebView app in
`FitTrackerAndroid/`. Read `docs/README.md` first; it points to the overview,
architecture, design system, cardio, development and roadmap docs.

Rules that always apply:

- Never run the app, tests or scripts against the production database or real
  keys. Run the app with `bun run dev:local` (in-memory MongoDB, placeholder
  keys, http://localhost:3100).
- Before calling a web change done, run the six checks in `docs/DEVELOPMENT.md`.
  The tests in `tests/` are local only (gitignored).
- New UI follows `docs/DESIGN-SYSTEM.md` and uses tokens only
  (`bun run lint:tokens`).
- The repository is public: commit no private plans, reports, screenshots,
  personal data or machine paths.
- Commit, push, open a PR or merge only when the owner asks, each time. A push to
  `main` deploys production; a `version.json` bump releases the Android app to
  every installed copy.
- When a change alters something the docs state, update the doc in the same
  change.
