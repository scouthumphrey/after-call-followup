"use client";

import { useActionState } from "react";
import { saveTemplate, type FormState } from "../actions";

export function TemplateForm(props: { channel: string; subject: string | null; body: string; canEdit: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveTemplate, null);
  return (
    <form action={action}>
      <input type="hidden" name="channel" value={props.channel} />
      {props.channel === "email" && (
        <>
          <label htmlFor={`subject-${props.channel}`}>Subject</label>
          <input id={`subject-${props.channel}`} name="subject" type="text" defaultValue={props.subject ?? ""} />
        </>
      )}
      <label htmlFor={`body-${props.channel}`}>Message</label>
      <textarea id={`body-${props.channel}`} name="body" defaultValue={props.body} />
      <div className="row">
        <button disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        {!props.canEdit && <span className="muted small">Callers can try, but the database only lets leadership save.</span>}
      </div>
      {state?.ok && <p className="notice ok">{state.ok}</p>}
      {state?.error && <p className="notice err">{state.error}</p>}
    </form>
  );
}
