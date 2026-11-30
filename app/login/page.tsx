import { Suspense } from "react";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4" style={{ ["--accent" as string]: "#8b5cf6" }}>
      <div className="card w-full max-w-sm p-8">
        <div className="mb-7 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center text-2xl text-white"
            style={{ background: "linear-gradient(135deg, var(--accent), #ff3fb4)", clipPath: "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)", boxShadow: "0 0 30px var(--accent)" }}>
            ◈
          </span>
          <div className="eyebrow mt-4">Agent station · Secure access</div>
          <h1 className="mt-1 font-display text-3xl font-bold">Brain</h1>
          <p className="mt-1 text-sm text-zinc-400">Sign in to command your crew</p>
        </div>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
