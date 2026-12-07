import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { getMe } from "@/lib/supabase/server";
import { signOut } from "./actions";

export const metadata: Metadata = {
  title: "After-Call Follow-Up",
  description: "Log a call, send the follow-up, keep the history. Demo data only.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  let me = null;
  try {
    me = (await getMe()).me;
  } catch {
    me = null;
  }
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <Link href="/" className="brand">
            After-Call Follow-Up
          </Link>
          {me && (
            <nav>
              <Link href="/">Leads</Link>
              <Link href="/outbox">Outbox</Link>
              <Link href="/templates">Templates</Link>
              <span className="who">
                {me.name} · <b>{me.role ?? "no role"}</b>
              </span>
              <form action={signOut}>
                <button className="link">Sign out</button>
              </form>
            </nav>
          )}
        </header>
        <div className="demo-banner">Demo data only. Messages go to the outbox; nothing is texted or emailed.</div>
        <main>{children}</main>
      </body>
    </html>
  );
}
