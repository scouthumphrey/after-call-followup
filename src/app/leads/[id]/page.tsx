import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMe } from "@/lib/supabase/server";
import { OPEN_STATUSES, OUTCOME_LABEL, STATUS_LABEL, type Call, type FollowUp, type Lead } from "@/lib/followup";
import { setLeadStatus } from "../../actions";
import { AfterCallForm } from "./after-call-form";

export const dynamic = "force-dynamic";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "medium", timeStyle: "short" }) + " MT";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const leadId = Number(id);
  const { supabase, me } = await getMe();
  if (!me) redirect("/login");

  const [{ data: lead }, { data: calls }, { data: followUps }, { data: templates }, { data: profiles }] = await Promise.all([
    supabase.from("leads").select("*").eq("id", leadId).maybeSingle(),
    supabase.from("calls").select("*").eq("lead_id", leadId).order("id", { ascending: false }),
    supabase.from("follow_ups").select("*").eq("lead_id", leadId).order("id"),
    supabase.from("templates").select("channel, subject, body"),
    supabase.from("profiles").select("id, full_name"),
  ]);
  if (!lead) notFound();
  const l = lead as Lead;
  const names = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));
  const fu = (followUps ?? []) as FollowUp[];
  const attempts = new Set(fu.map((f) => f.call_id)).size;
  const open = (OPEN_STATUSES as readonly string[]).includes(l.status);
  const canFollowUp = open && attempts < 3;
  const text = templates?.find((t) => t.channel === "text");
  const email = templates?.find((t) => t.channel === "email");

  return (
    <>
      <p className="small">
        <Link href="/">← All leads</Link>
      </p>
      <h1>
        {l.first_name} {l.last_name}
      </h1>
      <p className="sub">
        {l.company} · {l.phone} · {l.email} · <span className={`chip ${l.status}`}>{STATUS_LABEL[l.status]}</span> ·{" "}
        {attempts} of 3 follow-ups used
      </p>

      <div className="grid">
        <div className="card">
          <h2>After the call</h2>
          {l.status === "do_not_contact" ? (
            <p className="muted">This lead asked not to be contacted. The database won&apos;t accept calls or messages for them.</p>
          ) : (
            <AfterCallForm
              leadId={l.id}
              firstName={l.first_name}
              canFollowUp={canFollowUp}
              blockedReason={!open ? `This lead is ${STATUS_LABEL[l.status].toLowerCase()}, so no follow-up is sent.` : "This lead already had three follow-ups."}
              text={text?.body ?? ""}
              emailSubject={email?.subject ?? ""}
              email={email?.body ?? ""}
            />
          )}
        </div>

        <div className="card">
          <h2>Call history</h2>
          {(calls ?? []).length === 0 && <p className="muted">No calls yet.</p>}
          {((calls ?? []) as Call[]).map((c) => {
            const sent = fu.filter((f) => f.call_id === c.id);
            return (
              <div key={c.id} style={{ borderBottom: "1px solid var(--line)", padding: "8px 0" }}>
                <b>
                  #{c.attempt_number} {OUTCOME_LABEL[c.outcome]}
                </b>
                {c.reason && <> · “{c.reason}”</>}
                <div className="muted small">
                  {when(c.called_at)} · {names.get(c.caller_id ?? "") ?? "Unknown"}
                  {sent.length > 0 && <> · follow-up sent ({sent.map((s) => s.channel).join(" + ")})</>}
                </div>
              </div>
            );
          })}
          <p className="muted small">History is append-only: calls are added, never edited or deleted.</p>
        </div>
      </div>

      {me.role === "leadership" && (
        <div className="card">
          <h2>Leadership</h2>
          <form action={setLeadStatus} className="row">
            <input type="hidden" name="leadId" value={l.id} />
            {l.status === "do_not_contact" ? (
              <button name="status" value="new" className="secondary">
                Clear do-not-contact
              </button>
            ) : (
              <button name="status" value="do_not_contact" className="secondary">
                Mark do not contact
              </button>
            )}
          </form>
        </div>
      )}
    </>
  );
}
