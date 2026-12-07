// Public health check: is the app up, and can it reach Supabase? No lead data is read or returned.
export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let database = false;
  if (url && key) {
    try {
      const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: key }, cache: "no-store", signal: AbortSignal.timeout(5000) });
      database = res.ok;
    } catch {
      database = false;
    }
  }
  const ok = database;
  return Response.json(
    { ok, app: true, supabase: database, ms: Date.now() - started, time: new Date().toISOString() },
    { status: ok ? 200 : 503 },
  );
}
