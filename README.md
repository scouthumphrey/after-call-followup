# After-Call Follow-Up

After a cold call, the caller answers "Did they answer? What happened?" and the app logs the call and writes the personalized follow-up text and email to an outbox, all in one step. The database refuses any follow-up to a lead who booked, opted out, or already got three. Demo data only: nothing is ever texted or emailed.

**Live:** https://after-call-followup.vercel.app · health check: https://after-call-followup.vercel.app/health

Built for the BYU AI in Business Product Build project (team LaMont: Scout Humphrey, Joshua Davis, Joshua Hamblin). See [SPEC.md](SPEC.md), [DECISIONS.md](DECISIONS.md) and [CLAUDE.md](CLAUDE.md).

## Run the tests

You need Node 20+ and a local Postgres (`brew install postgresql@16` on a Mac).

```bash
npm install
npm test        # starts a throwaway Postgres, runs the migration, tests the rule and roles
```

## Set up Supabase (once)

1. SQL Editor: run `supabase/migrations/20261207000000_init.sql`, then `supabase/seed.sql`, then (for the video) `supabase/demo-leads-video.sql`.
2. Authentication, Users, Add user: create `caller@demo.test` and `boss@demo.test` (Auto Confirm on).
3. Make the boss leadership:
   ```sql
   update public.profiles set role = 'leadership'
   where id = (select id from auth.users where email = 'boss@demo.test');
   ```

## Run the app locally

Create `.env.local` (never commit it):

```
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Then `npm run dev` and open http://localhost:3000.

## Pages

| Page | Who | What |
| --- | --- | --- |
| `/login` | anyone | Sign in |
| `/` | callers, leadership | Leads, status, follow-ups used |
| `/leads/[id]` | callers, leadership | After-call prompt, preview, call history; leadership can mark do-not-contact |
| `/outbox` | callers, leadership | Every follow-up the app "sent" |
| `/templates` | read: everyone signed in; edit: leadership | Text and email templates |
| `/health` | anyone | `{"ok": true}` when the app can reach Supabase |

## MCP server

`/api/mcp` (Streamable HTTP) with two tools:

| Tool | Who may call it | What it does |
| --- | --- | --- |
| `log_call(lead, outcome, reason?)` | the MCP's account, if its role is caller or leadership | Adds a call to the lead's history |
| `send_follow_up(lead)` | same | Writes the text and email for the lead's latest call to the outbox; the database refuses booked, not-interested, do-not-contact and over-limit leads |

It needs these environment variables (Vercel: Settings > Environment Variables):

```
MCP_PASSWORD=a long random string        # the server's own password
MCP_USER_EMAIL=caller@demo.test          # the one account the MCP acts as
MCP_USER_PASSWORD=that account's password
```

Clients send the password as `Authorization: Bearer <MCP_PASSWORD>`, or, for clients that only take a URL (like a claude.ai custom connector), as `https://your-app.vercel.app/api/mcp?key=<MCP_PASSWORD>`.
