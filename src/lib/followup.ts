// Shared by the web app and the MCP server, so both go through the same database rule.
import type { SupabaseClient } from "@supabase/supabase-js";

export const OUTCOMES = ["no_answer", "voicemail", "unclear", "booked", "not_interested"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const FOLLOW_UP_OUTCOMES: readonly Outcome[] = ["no_answer", "voicemail", "unclear"];
export const OPEN_STATUSES = ["new", "in_progress"] as const;

export const OUTCOME_LABEL: Record<Outcome, string> = {
  no_answer: "No answer",
  voicemail: "Left voicemail",
  unclear: "Unclear, push once more",
  booked: "Booked",
  not_interested: "Not interested",
};

export const STATUS_LABEL: Record<string, string> = {
  new: "New",
  in_progress: "In progress",
  booked: "Booked",
  not_interested: "Not interested",
  do_not_contact: "Do not contact",
  filtered_out: "Filtered out",
};

export type Lead = {
  id: number;
  first_name: string;
  last_name: string;
  company: string;
  phone: string;
  email: string;
  status: string;
};

export type Call = {
  id: number;
  lead_id: number;
  caller_id: string | null;
  called_at: string;
  answered: boolean;
  outcome: Outcome;
  reason: string | null;
  attempt_number: number;
};

export type FollowUp = {
  id: number;
  call_id: number;
  lead_id: number;
  channel: "text" | "email";
  subject: string | null;
  message: string;
  sent_at: string;
  sent_by: string | null;
};

/** An error the database raised on purpose (the rule, a role, or a missing reason). */
export class Refused extends Error {
  constructor(public readonly raw: string) {
    super(explain(raw));
  }
}

export function explain(raw: string): string {
  if (raw.includes("follow_up_not_allowed")) {
    const detail = raw.split("follow_up_not_allowed:")[1]?.trim();
    return `The database refused the follow-up (follow_up_not_allowed)${detail ? `: ${detail}` : ""}.`;
  }
  if (raw.includes("call_not_allowed")) {
    const detail = raw.split("call_not_allowed:")[1]?.trim();
    return `The database refused the call log (call_not_allowed)${detail ? `: ${detail}` : ""}.`;
  }
  if (raw.includes("reason_required")) return "A reason is required when the lead is not interested.";
  if (raw.includes("row-level security")) return "Your role isn't allowed to do that (row-level security).";
  if (raw.includes("permission denied")) return "Your role isn't allowed to do that (permission denied).";
  if (raw.includes("append_only")) return "Call history can't be changed or deleted.";
  return raw;
}

export async function logCall(
  sb: SupabaseClient,
  input: { leadId: number; outcome: Outcome; reason?: string | null },
): Promise<Call> {
  const answered = !["no_answer", "voicemail"].includes(input.outcome);
  const { data, error } = await sb
    .from("calls")
    .insert({ lead_id: input.leadId, answered, outcome: input.outcome, reason: input.reason?.trim() || null })
    .select()
    .single();
  if (error) throw new Refused(error.message);
  return data as Call;
}

/** Writes the text and email for a call to the outbox. Empty array = this call was already followed up. */
export async function sendFollowUp(sb: SupabaseClient, callId: number): Promise<FollowUp[]> {
  const { data, error } = await sb.rpc("send_follow_up", { p_call_id: callId });
  if (error) throw new Refused(error.message);
  return (data ?? []) as FollowUp[];
}

export async function latestCall(sb: SupabaseClient, leadId: number): Promise<Call | null> {
  const { data, error } = await sb
    .from("calls")
    .select()
    .eq("lead_id", leadId)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Refused(error.message);
  return (data as Call) ?? null;
}

export function render(body: string, firstName: string) {
  return body.split("{first_name}").join(firstName);
}
