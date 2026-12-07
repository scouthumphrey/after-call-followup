"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { FOLLOW_UP_OUTCOMES, OUTCOMES, Refused, explain, logCall, sendFollowUp, type Outcome } from "@/lib/followup";

export type FormState = { ok?: string; error?: string } | null;

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(form.get("email") ?? ""),
    password: String(form.get("password") ?? ""),
  });
  if (error) return { error: "That email and password didn't match." };
  const next = String(form.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

// The after-call prompt: log the call the caller describes, then (if they ticked it) send the follow-up.
export async function logCallAction(_: FormState, form: FormData): Promise<FormState> {
  const leadId = Number(form.get("leadId"));
  const outcome = String(form.get("outcome") ?? "") as Outcome;
  const reason = String(form.get("reason") ?? "");
  const send = form.get("send") === "on";
  if (!OUTCOMES.includes(outcome)) return { error: "Choose what happened on the call first." };

  const supabase = await createClient();
  let callId: number;
  try {
    const call = await logCall(supabase, { leadId, outcome, reason });
    callId = call.id;
  } catch (e) {
    return { error: e instanceof Refused ? e.message : String(e) };
  }

  let note = "Call logged.";
  if (send && FOLLOW_UP_OUTCOMES.includes(outcome)) {
    try {
      const sent = await sendFollowUp(supabase, callId);
      note = sent.length ? "Call logged. Text and email are in the outbox." : "Call logged. This follow-up was already sent.";
    } catch (e) {
      revalidatePath(`/leads/${leadId}`);
      return { error: `Call logged, but ${e instanceof Refused ? e.message : String(e)}` };
    }
  }
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/");
  revalidatePath("/outbox");
  return { ok: note };
}

export async function setLeadStatus(form: FormData) {
  const leadId = Number(form.get("leadId"));
  const status = String(form.get("status") ?? "");
  if (!["do_not_contact", "new"].includes(status)) return;
  const supabase = await createClient();
  const { data, error } = await supabase.from("leads").update({ status }).eq("id", leadId).select("id");
  if (error) throw new Error(explain(error.message));
  if (!data?.length) throw new Error("Only leadership can change a lead's status.");
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/");
}

export async function saveTemplate(_: FormState, form: FormData): Promise<FormState> {
  const channel = String(form.get("channel"));
  const body = String(form.get("body") ?? "");
  const subject = form.get("subject") === null ? null : String(form.get("subject"));
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("templates")
    .update({ body, ...(channel === "email" ? { subject } : {}), updated_at: new Date().toISOString() })
    .eq("channel", channel)
    .select("id");
  if (error) {
    if (error.message.includes("body_has_first_name")) return { error: "The template must include {first_name}." };
    return { error: explain(error.message) };
  }
  if (!data?.length) return { error: "Refused by the database: only leadership can edit templates (row-level security). Nothing was changed." };
  revalidatePath("/templates");
  return { ok: "Saved." };
}
