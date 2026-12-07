// Two locks on the MCP server:
// 1. A password on the server itself (MCP_PASSWORD), sent as "Authorization: Bearer ..." or ?key=...
// 2. The server acts as ONE demo account (MCP_USER_EMAIL / MCP_USER_PASSWORD). Its role comes from
//    the database, never from the model, and the database's rule and row-level security still apply.
import { timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function passwordOk(request: Request): boolean {
  const expected = process.env.MCP_PASSWORD;
  if (!expected) return false; // no password configured = server closed
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const fromQuery = new URL(request.url).searchParams.get("key") ?? "";
  const given = bearer || fromQuery;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type Acting = {
  sb: SupabaseClient;
  userId: string;
  email: string;
  role: "caller" | "leadership" | null;
};

let cached: { sb: SupabaseClient; userId: string; email: string; expiresAt: number } | null = null;

export async function actingUser(): Promise<Acting> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const email = process.env.MCP_USER_EMAIL;
  const password = process.env.MCP_USER_PASSWORD;
  if (!url || !key || !email || !password) {
    throw new Error("The MCP server isn't configured: set MCP_USER_EMAIL and MCP_USER_PASSWORD.");
  }

  if (!cached || cached.expiresAt - 60 < Date.now() / 1000) {
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data.session) throw new Error("The MCP server's demo account couldn't sign in.");
    cached = { sb, userId: data.user.id, email, expiresAt: data.session.expires_at ?? Date.now() / 1000 + 300 };
  }

  // Read the role fresh every time, so a role change in the database takes effect immediately.
  const { data: profile } = await cached.sb.from("profiles").select("role").eq("id", cached.userId).maybeSingle();
  return { sb: cached.sb, userId: cached.userId, email: cached.email, role: (profile?.role as Acting["role"]) ?? null };
}
