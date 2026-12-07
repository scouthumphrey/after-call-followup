import Link from "next/link";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/supabase/server";
import type { FollowUp } from "@/lib/followup";

export const dynamic = "force-dynamic";

export default async function OutboxPage() {
  const { supabase, me } = await getMe();
  if (!me) redirect("/login");
  const [{ data: rows }, { data: leads }, { data: profiles }] = await Promise.all([
    supabase.from("follow_ups").select("*").order("id", { ascending: false }).limit(100),
    supabase.from("leads").select("id, first_name, last_name, phone, email"),
    supabase.from("profiles").select("id, full_name"),
  ]);
  const leadById = new Map((leads ?? []).map((l) => [l.id, l]));
  const names = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));

  return (
    <>
      <h1>Outbox</h1>
      <p className="sub">Every follow-up the app has “sent.” In this demo nothing leaves the app; this is where the messages land.</p>
      {(rows ?? []).length === 0 && <p className="card muted">Nothing sent yet.</p>}
      {((rows ?? []) as FollowUp[]).map((f) => {
        const l = leadById.get(f.lead_id);
        return (
          <div key={f.id} className="card">
            <div className="row" style={{ marginTop: 0, justifyContent: "space-between" }}>
              <span>
                <span className="chip">{f.channel === "text" ? "Text" : "Email"}</span>{" "}
                to <Link href={`/leads/${f.lead_id}`}>{l ? `${l.first_name} ${l.last_name}` : `Lead ${f.lead_id}`}</Link>{" "}
                <span className="muted small">{f.channel === "text" ? l?.phone : l?.email}</span>
              </span>
              <span className="muted small">
                {new Date(f.sent_at).toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "medium", timeStyle: "short" })} MT ·{" "}
                {names.get(f.sent_by ?? "") ?? "SQL editor"}
              </span>
            </div>
            {f.subject && <p className="small"><b>Subject:</b> {f.subject}</p>}
            <div className="preview" style={{ marginTop: 8 }}>{f.message}</div>
          </div>
        );
      })}
    </>
  );
}
