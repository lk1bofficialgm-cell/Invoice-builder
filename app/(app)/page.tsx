import Link from "next/link";
import { getSettings } from "@/lib/settings";
import { getWorld } from "@/lib/brain/world";
import { CommandBase } from "@/components/command-base";

export default async function Home() {
  const [settings, world] = await Promise.all([getSettings(), getWorld()]);
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{settings.appName} <span className="accent-text">Command Base</span></h1>
          <p className="text-sm text-zinc-400">{settings.tagline}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/agents/new" className="btn-primary">+ New agent</Link>
          <Link href="/reviews" className="btn-secondary">Review Bay</Link>
        </div>
      </header>
      <CommandBase initial={world} />
    </div>
  );
}
