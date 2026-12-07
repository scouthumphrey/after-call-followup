// The business rule and the roles, tested against the real migration.
// Written before the migration existed; each test maps to a "Done means" line in SPEC.md.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addLead, addUser, as, freshDb, type Db } from "./helpers";

let db: Db;
let caller: string;
let caller2: string;
let boss: string;

beforeAll(async () => {
  db = await freshDb();
  caller = await addUser(db, "caller@demo.test");
  caller2 = await addUser(db, "caller2@demo.test");
  boss = await addUser(db, "boss@demo.test", "leadership");
  await db.admin.query(`
    insert into public.templates (channel, subject, body) values
      ('text', null, 'Hi {first_name}, sorry I missed you! Grab a time here: https://dezignassist.com/start'),
      ('email', 'Quick follow-up', 'Hi {first_name}, I just tried calling. Grab a time here: https://dezignassist.com/start')
  `);
});

afterAll(async () => {
  await db?.close();
});

async function logCall(user: string, leadId: number, outcome: string, reason: string | null = null) {
  const answered = !["no_answer", "voicemail"].includes(outcome);
  return as(db, user, async (q) => {
    const { rows } = await q(
      `insert into public.calls (lead_id, answered, outcome, reason) values ($1, $2, $3, $4) returning *`,
      [leadId, answered, outcome, reason],
    );
    return rows[0];
  });
}

async function sendFollowUp(user: string, callId: number) {
  return as(db, user, async (q) => (await q(`select * from public.send_follow_up($1)`, [callId])).rows);
}

async function leadStatus(leadId: number) {
  return (await db.admin.query(`select status from public.leads where id = $1`, [leadId])).rows[0].status;
}

describe("after-call follow-up", () => {
  it("logs a no-answer call and sends one text and one email with the lead's first name", async () => {
    const lead = await addLead(db, "Avery");
    const call = await logCall(caller, lead, "no_answer");
    expect(call.attempt_number).toBe(1);
    expect(call.caller_id).toBe(caller);

    const sent = await sendFollowUp(caller, call.id);
    expect(sent.map((r) => r.channel).sort()).toEqual(["email", "text"]);
    for (const r of sent) expect(r.message.startsWith("Hi Avery,")).toBe(true);
    expect(await leadStatus(lead)).toBe("in_progress");
  });

  it("marks a lead booked when the call books", async () => {
    const lead = await addLead(db, "Blake");
    await logCall(caller, lead, "booked");
    expect(await leadStatus(lead)).toBe("booked");
  });
});

describe("the rule: never message a booked or opted-out lead", () => {
  for (const status of ["booked", "not_interested", "do_not_contact"]) {
    it(`refuses a follow-up through the app path for a ${status} lead`, async () => {
      const lead = await addLead(db, "Casey");
      const call = await logCall(caller, lead, "unclear");
      await db.admin.query(`update public.leads set status = $2 where id = $1`, [lead, status]);
      await expect(sendFollowUp(caller, call.id)).rejects.toThrow(/follow_up_not_allowed/);
    });
  }

  it("refuses a follow-up after the caller logs the lead as booked", async () => {
    const lead = await addLead(db, "Dana");
    const first = await logCall(caller, lead, "no_answer");
    await logCall(caller, lead, "booked");
    await expect(sendFollowUp(caller, first.id)).rejects.toThrow(/follow_up_not_allowed/);
  });

  it("refuses a direct insert that skips the app, even from the SQL editor", async () => {
    const lead = await addLead(db, "Emery");
    const call = await logCall(caller, lead, "voicemail");
    await db.admin.query(`update public.leads set status = 'booked' where id = $1`, [lead]);
    await expect(
      db.admin.query(
        `insert into public.follow_ups (call_id, lead_id, channel, message) values ($1, $2, 'text', 'Hi Emery')`,
        [call.id, lead],
      ),
    ).rejects.toThrow(/follow_up_not_allowed/);
  });

  it("refuses a follow-up for a call that was answered and booked or not interested", async () => {
    const lead = await addLead(db, "Finley");
    const call = await logCall(caller, lead, "not_interested", "Staffing covered for the year");
    await expect(sendFollowUp(caller, call.id)).rejects.toThrow(/follow_up_not_allowed/);
  });

  it("refuses to log a call to a do-not-contact lead", async () => {
    const lead = await addLead(db, "Gray", "do_not_contact");
    await expect(logCall(caller, lead, "no_answer")).rejects.toThrow(/call_not_allowed/);
  });
});

describe("the rule: at most three follow-up attempts", () => {
  it("allows three attempts, filters the lead out, then refuses a fourth", async () => {
    const lead = await addLead(db, "Harper");
    for (let i = 1; i <= 3; i++) {
      const call = await logCall(caller, lead, "no_answer");
      expect(call.attempt_number).toBe(i);
      await sendFollowUp(caller, call.id);
    }
    expect(await leadStatus(lead)).toBe("filtered_out");
    const fourth = await logCall(caller, lead, "no_answer");
    await expect(sendFollowUp(caller, fourth.id)).rejects.toThrow(/follow_up_not_allowed/);
    const { rows } = await db.admin.query(`select count(*)::int as n from public.follow_ups where lead_id = $1`, [lead]);
    expect(rows[0].n).toBe(6);
  });

  it("records only one attempt when send is clicked twice for the same call", async () => {
    const lead = await addLead(db, "Indy");
    const call = await logCall(caller, lead, "no_answer");
    await sendFollowUp(caller, call.id);
    const again = await sendFollowUp(caller, call.id);
    expect(again).toHaveLength(0);
    const { rows } = await db.admin.query(`select count(*)::int as n from public.follow_ups where lead_id = $1`, [lead]);
    expect(rows[0].n).toBe(2);
  });
});

describe("call log rules", () => {
  it("refuses not-interested without a reason", async () => {
    const lead = await addLead(db, "Jules");
    await expect(logCall(caller, lead, "not_interested")).rejects.toThrow(/reason_required/);
  });

  it("logs the call as the signed-in caller even if another caller id is sent", async () => {
    const lead = await addLead(db, "Kai");
    const call = await as(db, caller, async (q) =>
      (await q(
        `insert into public.calls (lead_id, caller_id, answered, outcome) values ($1, $2, false, 'no_answer') returning *`,
        [lead, caller2],
      )).rows[0],
    );
    expect(call.caller_id).toBe(caller);
  });

  it("never lets anyone change or delete call history, not even the SQL editor", async () => {
    const lead = await addLead(db, "Lane");
    const call = await logCall(caller, lead, "no_answer");
    await sendFollowUp(caller, call.id);
    await expect(db.admin.query(`update public.calls set outcome = 'booked' where id = $1`, [call.id])).rejects.toThrow(/append_only/);
    await expect(db.admin.query(`delete from public.calls where id = $1`, [call.id])).rejects.toThrow(/append_only/);
    await expect(db.admin.query(`delete from public.follow_ups where call_id = $1`, [call.id])).rejects.toThrow(/append_only/);
  });
});

describe("roles", () => {
  it("refuses a caller editing or deleting a call log", async () => {
    const lead = await addLead(db, "Morgan");
    const call = await logCall(caller, lead, "no_answer");
    await expect(as(db, caller, (q) => q(`update public.calls set reason = 'x' where id = $1`, [call.id]))).rejects.toThrow(/permission denied/);
    await expect(as(db, caller, (q) => q(`delete from public.calls where id = $1`, [call.id]))).rejects.toThrow(/permission denied/);
  });

  it("refuses a caller sending a follow-up for another caller's call", async () => {
    const lead = await addLead(db, "Noel");
    const call = await logCall(caller, lead, "no_answer");
    await expect(sendFollowUp(caller2, call.id)).rejects.toThrow(/row-level security|follow_up_not_allowed/);
  });

  it("lets a caller read leads but not delete them; leadership can delete a lead with no history", async () => {
    const lead = await addLead(db, "Oakley");
    const seen = await as(db, caller, async (q) => (await q(`select id from public.leads where id = $1`, [lead])).rows);
    expect(seen).toHaveLength(1);
    const del = await as(db, caller, (q) => q(`delete from public.leads where id = $1`, [lead]));
    expect(del.rowCount).toBe(0);
    const bossDel = await as(db, boss, (q) => q(`delete from public.leads where id = $1`, [lead]));
    expect(bossDel.rowCount).toBe(1);
  });

  it("only leadership can edit templates or mark a lead do-not-contact", async () => {
    const lead = await addLead(db, "Parker");
    const t = await as(db, caller, (q) => q(`update public.templates set body = 'Hey {first_name}' where channel = 'text'`));
    expect(t.rowCount).toBe(0);
    const l = await as(db, caller, (q) => q(`update public.leads set status = 'do_not_contact' where id = $1`, [lead]));
    expect(l.rowCount).toBe(0);

    const t2 = await as(db, boss, (q) => q(`update public.templates set body = body where channel = 'text'`));
    expect(t2.rowCount).toBe(1);
    const l2 = await as(db, boss, (q) => q(`update public.leads set status = 'do_not_contact' where id = $1`, [lead]));
    expect(l2.rowCount).toBe(1);
  });

  it("refuses a template without the {first_name} placeholder", async () => {
    await expect(
      as(db, boss, (q) => q(`update public.templates set body = 'Hi there' where channel = 'text'`)),
    ).rejects.toThrow(/first_name/);
  });

  it("shows nothing to a visitor who is not signed in", async () => {
    await addLead(db, "Quinn");
    await expect(as(db, null, (q) => q(`select * from public.leads`))).rejects.toThrow(/permission denied/);
  });

  it("gives every new sign-up the caller role, never leadership", async () => {
    const id = await addUser(db, "new@demo.test");
    const { rows } = await db.admin.query(`select role from public.profiles where id = $1`, [id]);
    expect(rows[0].role).toBe("caller");
    await expect(as(db, id, (q) => q(`update public.profiles set role = 'leadership' where id = $1`, [id]))).rejects.toThrow(/permission denied/);
  });
});
