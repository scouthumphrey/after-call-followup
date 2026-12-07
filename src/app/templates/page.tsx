import { redirect } from "next/navigation";
import { getMe } from "@/lib/supabase/server";
import { TemplateForm } from "./template-form";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  const { supabase, me } = await getMe();
  if (!me) redirect("/login");
  const { data } = await supabase.from("templates").select("channel, subject, body").order("channel", { ascending: false });
  const isLeadership = me.role === "leadership";

  return (
    <>
      <h1>Templates</h1>
      <p className="sub">
        {"{first_name}"} is replaced with the lead&apos;s first name.{" "}
        {isLeadership ? "You're leadership, so you can edit these." : "Only leadership can save changes."}
      </p>
      <div className="grid">
        {(data ?? []).map((t) => (
          <div key={t.channel} className="card">
            <h2>{t.channel === "text" ? "Text message" : "Email"}</h2>
            <TemplateForm channel={t.channel} subject={t.subject} body={t.body} canEdit={isLeadership} />
          </div>
        ))}
      </div>
    </>
  );
}
