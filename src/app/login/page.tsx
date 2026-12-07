import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="login card">
      <h1>Sign in</h1>
      <p className="sub">Use a demo account your team set up in Supabase.</p>
      <LoginForm next={next ?? "/"} />
    </div>
  );
}
