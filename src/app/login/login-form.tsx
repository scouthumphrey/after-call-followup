"use client";

import { useActionState } from "react";
import { signIn, type FormState } from "../actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signIn, null);
  return (
    <form action={action}>
      <input type="hidden" name="next" value={next} />
      <label htmlFor="email">Email</label>
      <input id="email" name="email" type="email" autoComplete="username" required />
      <label htmlFor="password">Password</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required />
      <div className="row">
        <button disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
      </div>
      {state?.error && <p className="notice err">{state.error}</p>}
    </form>
  );
}
