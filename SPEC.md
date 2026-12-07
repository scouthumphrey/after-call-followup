# SPEC.md: After-Call Follow-Up

## One sentence
When an outbound caller ends a call, the app asks "Answered? Booked?", then sends the right personalized text and email and adds the call to the lead's history, without ever messaging a lead who booked, opted out, or already got three follow-ups.

## Who uses it (roles)
- **Caller**: the outbound appointment setter (one today, a second being trained). Logs their own calls, sends follow-ups for leads they called, sees all leads and call history. Cannot edit or delete any call log (their own or another caller's), cannot delete leads, cannot edit templates.
- **Leadership**: the owner and two leads. Everything a caller can see, plus: edit the text and email templates, mark a lead do-not-contact, and delete a lead. Cannot edit or delete past call logs either.
- Every page that shows a lead or call needs a login. No public pages except the health check.

## What it must do

### Records (where they live)
- **leads**: first name, last name, company, phone, email, status (`new`, `in_progress`, `booked`, `not_interested`, `do_not_contact`, `filtered_out`), created_at. Source of truth today is the company's Notion CRM; for the class build, leads are demo data in our own database. Real leads only with leadership's written consent naming our hosts.
- **calls**: lead, caller, timestamp, answered (yes/no), outcome (`no_answer`, `booked`, `not_interested`, `unclear`, `voicemail`), reason (required when not_interested), attempt_number. Append-only.
- **follow_ups**: lead, call, channel (`text` or `email`), template used, rendered message, sent_at, sent_by. Append-only.
- **templates**: name, channel, body with a `{first_name}` placeholder. Leadership-only edits.

### The rule that must never break (enforced by the database)
A follow-up can only be recorded for a lead whose status is `new` or `in_progress`, and a lead can never have more than three follow-up attempts. An attempt is one after-call send (the text and email from the same call count as one attempt). Any insert into `follow_ups` that breaks this is rejected by the database itself, not just hidden in the app, with the error `follow_up_not_allowed`.

### Features
1. **After-call prompt.** After a call, the caller answers: answered? then booked / not interested (reason required) / unclear / no answer or voicemail. The app never picks an outcome; nothing is saved until the caller chooses.
2. **One-click follow-up.** For `no_answer`, `voicemail` or `unclear`, one button sends the text and the email from the current templates with the lead's first name filled in. Shows a preview first. For `booked` and `not_interested`, no follow-up is offered.
3. **Append-only call history.** Every call becomes a new `calls` row with the next attempt number. Status updates: `booked` → booked (handed to a closer), `not_interested` → not_interested, third attempt with no booking → filtered_out.
4. **Roles.** As listed above, enforced by database permissions (row-level security), not only by hiding buttons.
5. **MCP server with two tools.** `log_call(lead, outcome, reason?)` and `send_follow_up(lead)`, where `lead` is an id or a name or company (answered is worked out from the outcome). The server needs its own password, acts as one demo account set in environment variables, checks that account's role in the database before acting, and obeys the same rule; a refused action returns the database's error.

## How I'd know it works (Done means)
- [ ] A caller logs a no-answer call and sends a follow-up: one `calls` row and one text + one email in `follow_ups`, each starting "Hi {first name}" with the lead's real first name.
- [ ] Sending a follow-up to a `booked`, `not_interested` or `do_not_contact` lead is refused by the database with `follow_up_not_allowed`, from the app, from the MCP server, and from a direct SQL insert.
- [ ] A fourth follow-up attempt to the same lead is refused the same way, and after the third attempt with no booking the lead shows `filtered_out`.
- [ ] Clicking "send" twice quickly for the same call records only one attempt.
- [ ] Marking a call `not_interested` without a reason is refused.
- [ ] A caller trying to update or delete any `calls` row, delete a lead, or edit a template is refused; leadership editing a template succeeds.
- [ ] Logged-out visitors get redirected to login on every page except `/health`.
- [ ] Logging a call and sending its follow-up takes under 1 minute (today: 3 to 4 minutes).

## What it won't do (this version)
- Talk to, pitch or book prospects. A human always talks.
- Dial calls, record calls, or detect AI call screeners.
- Generate the owner's end-of-day report (cut; can be built later from `calls`).
- Two-way texting or reading replies.
- Live sync with Notion (see Open Questions).
- Send real texts or emails. The class build is a demo with made-up leads; a "send" writes the finished messages to the Outbox page only.

## Open Questions
- Can we connect to the Notion CRM, and will leadership approve it? Owner: Scout (asks leadership; their estimate is about a week).
- Which texting service (Google Voice has no official API; Twilio or similar needs business-texting registration). Owner: Scout, with leadership.
- Does a voicemail count as an attempt the same as no answer? Current decision: yes. Owner: Scout to confirm with leadership.
- How many times "push one more time" applies for `unclear`: current decision is it uses the same three-attempt cap. Owner: Scout.
