# CLAUDE.md

Read SPEC.md and DECISIONS.md before any change. SPEC.md is the source of truth; if a request conflicts with it, stop and ask.

## Rules for agents
- The business rule (no follow-up to booked, not_interested or do_not_contact leads; max three attempts) is enforced in the database. Never move it into app code only, never weaken it, never add a bypass "for testing."
- `calls` and `follow_ups` are append-only. Never write UPDATE or DELETE paths for them.
- Roles are enforced with Supabase row-level security. Every new table gets RLS enabled and policies for `caller` and `leadership` in the same migration.
- Use demo data only. Never add real names, phone numbers or emails to seeds, tests, fixtures or screenshots.
- Never add a real texting or email service. Follow-ups are written to the outbox (`follow_ups`) only.
- Write the failing test first for any change to the rule or the roles, then the code.
- One feature per branch and pull request; a teammate reviews before merge to `main`.
- Never commit secrets. Keys live in Vercel and Supabase environment settings and `.env.local` (gitignored).

## Commands
- `npm run dev`: local app
- `npm test`: all tests (starts a throwaway local Postgres, runs the migration, tests the rule and roles)
- `npm run test:db`: just the database tests
- `npm run build`: production build (needs the two NEXT_PUBLIC_SUPABASE_* variables)
- The MCP server is part of the app at `/api/mcp`; `npm run dev` serves it locally
