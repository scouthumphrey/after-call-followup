"use client";

import { startTransition, useActionState, useState } from "react";
import { logCallAction, type FormState } from "../../actions";
import { FOLLOW_UP_OUTCOMES, OUTCOME_LABEL, render, type Outcome } from "@/lib/followup";

type Props = {
  leadId: number;
  firstName: string;
  canFollowUp: boolean;
  blockedReason: string;
  text: string;
  emailSubject: string;
  email: string;
};

export function AfterCallForm({ leadId, firstName, canFollowUp, blockedReason, text, emailSubject, email }: Props) {
  const [state, action, pending] = useActionState<FormState, FormData>(logCallAction, null);
  const [answered, setAnswered] = useState<"yes" | "no" | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [send, setSend] = useState(true);

  // Clear the choices only after a successful save, so a refusal keeps what the caller picked.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.ok) {
      setAnswered(null);
      setOutcome(null);
      setSend(true);
    }
  }

  const options: Outcome[] = answered === "no" ? ["no_answer", "voicemail"] : ["booked", "not_interested", "unclear"];
  const followUpOutcome = outcome !== null && FOLLOW_UP_OUTCOMES.includes(outcome);

  return (
    <form
      onSubmit={(e) => {
        // Submit without React's automatic form reset, so a refused save keeps the caller's choices on screen.
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="leadId" value={leadId} />

      <label>Did they answer?</label>
      <div className="choices">
        {(["yes", "no"] as const).map((a) => (
          <label key={a} className="choice">
            <input
              type="radio"
              name="answered"
              checked={answered === a}
              onChange={() => {
                setAnswered(a);
                setOutcome(null);
              }}
            />
            {a === "yes" ? "Yes" : "No"}
          </label>
        ))}
      </div>

      {answered && (
        <>
          <label>{answered === "yes" ? "What happened?" : "Did you leave a voicemail?"}</label>
          <div className="choices">
            {options.map((o) => (
              <label key={o} className="choice">
                <input type="radio" name="outcome" value={o} checked={outcome === o} onChange={() => setOutcome(o)} />
                {OUTCOME_LABEL[o]}
              </label>
            ))}
          </div>
        </>
      )}

      {outcome === "not_interested" && (
        <>
          <label htmlFor="reason">Why? (required)</label>
          <input id="reason" name="reason" type="text" placeholder="e.g. Staffing covered for the year" />
        </>
      )}

      {followUpOutcome && (
        <>
          {canFollowUp ? (
            <>
              <label className="check">
                <input type="checkbox" name="send" checked={send} onChange={(e) => setSend(e.target.checked)} />
                Send the follow-up text and email
              </label>
              {send && (
                <>
                  <p className="small muted">Text</p>
                  <div className="preview">{render(text, firstName)}</div>
                  <p className="small muted">Email · {emailSubject}</p>
                  <div className="preview">{render(email, firstName)}</div>
                </>
              )}
            </>
          ) : (
            <p className="muted small">{blockedReason}</p>
          )}
        </>
      )}

      {outcome === "booked" && <p className="muted small">Booked leads go to a closer. No follow-up is sent.</p>}

      <div className="row">
        <button disabled={!outcome || pending}>
          {pending ? "Saving…" : followUpOutcome && canFollowUp && send ? "Log call and send follow-up" : "Log call"}
        </button>
      </div>
      {state?.ok && <p className="notice ok">{state.ok}</p>}
      {state?.error && <p className="notice err">{state.error}</p>}
    </form>
  );
}
