// MCP server: lets an AI client (Claude, ChatGPT, ...) log a call and send a follow-up.
// Same rule, same roles as the web app: every write goes through the database as the MCP's demo account.
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { actingUser, passwordOk, type Acting } from "@/lib/mcp-auth";
import {
  FOLLOW_UP_OUTCOMES,
  OUTCOMES,
  OUTCOME_LABEL,
  Refused,
  STATUS_LABEL,
  latestCall,
  logCall,
  sendFollowUp,
  type Lead,
} from "@/lib/followup";

const ALLOWED_ROLES = ["caller", "leadership"] as const;

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
const ok = (text: string): ToolResult => ({ content: [{ type: "text", text }] });
const refuse = (text: string): ToolResult => ({ content: [{ type: "text", text: `REFUSED. ${text}` }], isError: true });

// The role check happens here, in our API, before any tool acts.
async function withRole(fn: (a: Acting) => Promise<ToolResult>): Promise<ToolResult> {
  let acting: Acting;
  try {
    acting = await actingUser();
  } catch (e) {
    return refuse(e instanceof Error ? e.message : String(e));
  }
  if (!acting.role || !(ALLOWED_ROLES as readonly string[]).includes(acting.role)) {
    return refuse(`The MCP account (${acting.email}) has no caller or leadership role, so it may not log calls or send follow-ups.`);
  }
  try {
    return await fn(acting);
  } catch (e) {
    return refuse(e instanceof Refused ? e.message : e instanceof Error ? e.message : String(e));
  }
}

// Find one lead by id, or by first name / last name / company.
async function findLead(a: Acting, query: string): Promise<{ lead?: Lead; error?: string }> {
  const q = query.trim();
  if (/^\d+$/.test(q)) {
    const { data } = await a.sb.from("leads").select("*").eq("id", Number(q)).maybeSingle();
    return data ? { lead: data as Lead } : { error: `No lead with id ${q}.` };
  }
  const safe = q.replace(/[%,()]/g, " ");
  const { data } = await a.sb
    .from("leads")
    .select("*")
    .or(`first_name.ilike.%${safe}%,last_name.ilike.%${safe}%,company.ilike.%${safe}%`)
    .limit(6);
  const rows = (data ?? []) as Lead[];
  if (rows.length === 1) return { lead: rows[0] };
  if (rows.length === 0) return { error: `No lead matches "${q}".` };
  return {
    error: `"${q}" matches ${rows.length} leads; use the id: ${rows
      .map((l) => `${l.id} = ${l.first_name} ${l.last_name} (${l.company})`)
      .join("; ")}.`,
  };
}

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "log_call",
      {
        title: "Log a call",
        description:
          "Record what happened on a call the human caller just finished. The caller decides the outcome; never guess it. " +
          "Outcomes: no_answer, voicemail, unclear (answered but undecided), booked, not_interested (reason required). " +
          "Call history is append-only.",
        inputSchema: z.object({
          lead: z.string().describe("Lead id, or the lead's first name, last name or company"),
          outcome: z.enum(OUTCOMES),
          reason: z.string().optional().describe("Required when outcome is not_interested"),
        }),
      },
      async ({ lead, outcome, reason }) =>
        withRole(async (a) => {
          const found = await findLead(a, lead);
          if (!found.lead) return refuse(found.error!);
          const l = found.lead;
          const call = await logCall(a.sb, { leadId: l.id, outcome, reason });
          const after = (await a.sb.from("leads").select("status").eq("id", l.id).single()).data?.status as string;
          const open = after === "new" || after === "in_progress";
          const next = !FOLLOW_UP_OUTCOMES.includes(outcome)
            ? "No follow-up is sent for this outcome."
            : open
              ? "A follow-up can be sent with send_follow_up."
              : `No follow-up can be sent: the lead is ${STATUS_LABEL[after]?.toLowerCase() ?? after}.`;
          return ok(
            `Logged call #${call.attempt_number} to ${l.first_name} ${l.last_name} (${l.company}) as "${OUTCOME_LABEL[outcome]}". ` +
              `Lead is now ${STATUS_LABEL[after] ?? after}. ${next}`,
          );
        }),
    );

    server.registerTool(
      "send_follow_up",
      {
        title: "Send the follow-up",
        description:
          "Write the personalized follow-up text and email for the lead's most recent call to the outbox. " +
          "The database refuses it if the lead booked, is not interested, asked not to be contacted, or already had three follow-ups.",
        inputSchema: z.object({
          lead: z.string().describe("Lead id, or the lead's first name, last name or company"),
        }),
      },
      async ({ lead }) =>
        withRole(async (a) => {
          const found = await findLead(a, lead);
          if (!found.lead) return refuse(found.error!);
          const l = found.lead;
          const call = await latestCall(a.sb, l.id);
          if (!call) return refuse(`${l.first_name} ${l.last_name} has no logged calls yet. Log the call first.`);
          const sent = await sendFollowUp(a.sb, call.id);
          if (sent.length === 0) return ok(`The follow-up for ${l.first_name}'s latest call was already sent; nothing new was written.`);
          return ok(
            `Follow-up written to the outbox for ${l.first_name} ${l.last_name}:\n\n` +
              sent.map((f) => `${f.channel.toUpperCase()}${f.subject ? ` (subject: ${f.subject})` : ""}:\n${f.message}`).join("\n\n"),
          );
        }),
    );
  },
  { serverInfo: { name: "after-call-followup", version: "1.0.0" } },
);

async function guarded(request: Request): Promise<Response> {
  if (!passwordOk(request)) {
    return Response.json({ error: "Unauthorized: this MCP server needs its password." }, { status: 401 });
  }
  return handler(request);
}

export { guarded as GET, guarded as POST, guarded as DELETE };
