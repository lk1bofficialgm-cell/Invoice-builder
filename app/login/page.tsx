import { Suspense } from "react";
import { LoginForm } from "./login-form";
import { LogoIcon } from "@/components/icons";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4" style={{ ["--accent" as string]: "#8b5cf6" }}>
      <div className="card w-full max-w-sm p-8">
        <div className="mb-7 text-center">
          <LogoIcon size={72} className="mx-auto block drop-shadow-[0_0_16px_var(--accent)]" />
          <div className="eyebrow mt-4">Agent station · Secure access</div>
          <h1 className="mt-1 font-display text-5xl font-bold">Brain</h1>
          <p className="mt-1 text-sm text-zinc-400">Sign in to command your crew</p>
        </div>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
