import { getServerDict } from "@/lib/i18n/server";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  const { dict } = getServerDict();

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-bold tracking-tight">
            Fly<span className="text-indigo-600">In</span>Voice
          </h1>
          <p className="mt-1 text-sm text-slate-500">{dict.app.tagline}</p>
        </div>
        <div className="card p-6">
          <h2 className="text-lg font-semibold">{dict.login.title}</h2>
          <p className="mb-4 mt-1 text-sm text-slate-500">
            {dict.login.subtitle}
          </p>
          <LoginForm
            labels={{
              password: dict.login.password,
              signIn: dict.login.signIn,
              signingIn: dict.login.signingIn,
              error: dict.login.error,
            }}
          />
        </div>
      </div>
    </div>
  );
}
