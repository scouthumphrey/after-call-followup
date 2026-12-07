import Link from "next/link";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/supabase/server";
import { STATUS_LABEL, type Lead } from "@/lib/followup";

export const dynamic = "force-dynamic";

export default async function LeadsPage() {
  const { supabase, me } = await getMe();
  if (!me) redirect("/login");

  const [{ data: leads, error }, { data: calls }, { data: followUps }] = await Promise.all([
    supabase.from("leads").select("*").order("id"),
    supabase.from("calls").select("lead_id, called_at, outcome").order("id", { ascending: false }),
    supabase.from("follow_ups").select("lead_id, call_id"),
  ]);

  const lastCall = new Map<number, { called_at: string; outcome: string }>();
  for (const c of calls ?? []) if (!lastCall.has(c.lead_id)) lastCall.set(c.lead_id, c);
  const attempts = new Map<number, Set<number>>();
  for (const f of followUps ?? []) {
    if (!attempts.has(f.lead_id)) attempts.set(f.lead_id, new Set());
    attempts.get(f.lead_id)!.add(f.call_id);
  }

  return (
    <>
      <h1>Leads</h1>
      <p className="sub">Open a lead after you hang up to log the call and send the follow-up.</p>
      {error && <p className="notice err">{error.message}</p>}
      {me.role === null && (
        <p className="notice err">Your account has no role yet, so the database shows you nothing. Ask leadership to add you.</p>
      )}
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Lead</th>
              <th>Company</th>
              <th>Status</th>
              <th>Follow-ups</th>
              <th>Last call</th>
            </tr>
          </thead>
          <tbody>
            {(leads as Lead[] | null)?.map((l) => {
              const last = lastCall.get(l.id);
              return (
                <tr key={l.id}>
                  <td>
                    <Link href={`/leads/${l.id}`}>
                      {l.first_name} {l.last_name}
                    </Link>
                  </td>
                  <td>{l.company}</td>
                  <td>
                    <span className={`chip ${l.status}`}>{STATUS_LABEL[l.status] ?? l.status}</span>
                  </td>
                  <td>{attempts.get(l.id)?.size ?? 0} of 3</td>
                  <td className="muted small">
                    {last ? `${new Date(last.called_at).toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "short", timeStyle: "short" })}` : "Not called yet"}
                  </td>
                </tr>
              );
            })}
            {leads?.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">
                  No leads yet. Run supabase/seed.sql to load the demo leads.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
