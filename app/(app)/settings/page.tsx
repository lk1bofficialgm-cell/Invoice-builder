import { headers } from "next/headers";
import { getSettings } from "@/lib/settings";
import { updateSettings } from "@/lib/actions";
import { apiConfigured } from "@/lib/brain/run";
import { githubConfigured } from "@/lib/github";
import { CopyBox } from "@/components/copy-box";

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      <span>{ok ? "✅" : "⚪"}</span>
      <span className={ok ? "text-zinc-200" : "text-zinc-400"}>{children}</span>
    </li>
  );
}

export default async function SettingsPage() {
  const settings = await getSettings();
  const h = headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const mcpUrl = `${proto}://${host}/api/mcp`;
  const hasKey = Boolean(process.env.BRAIN_API_KEY);

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-8">
      <div><div className="eyebrow mb-1">System</div><h1 className="font-display text-4xl font-bold md:text-5xl">Settings</h1></div>

      <section className="card space-y-4 p-6">
        <h2 className="font-semibold">🔗 Connect Claude Code</h2>
        <p className="text-sm text-zinc-400">
          Claude Code (on your subscription) is the engine. Once connected, it can become any of your agents, move them around the
          base, save files to projects, and hand work in for your review.
        </p>
        <ol className="list-decimal space-y-3 pl-5 text-sm text-zinc-300">
          <li>
            Make sure <code className="accent-text">BRAIN_API_KEY</code> is set in your app&apos;s environment variables{" "}
            {hasKey ? <span className="text-green-400">(it is ✅)</span> : <span className="text-orange-300">(not set yet)</span>}.
          </li>
          <li>
            In a terminal, run this (put your key where it says <code>YOUR_BRAIN_API_KEY</code>):
            <div className="mt-2"><CopyBox text={`claude mcp add --transport http --scope user brain ${mcpUrl} --header "Authorization: Bearer YOUR_BRAIN_API_KEY"`} /></div>
          </li>
          <li>
            Start Claude Code and try:
            <div className="mt-2"><CopyBox text={`Use the brain tools. List my agents, then become the first one and make a small test file in a project called "Sandbox" and submit it for my review.`} /></div>
          </li>
        </ol>
        <p className="text-xs text-zinc-500">Keep your key private — anyone with it can control your agents.</p>
      </section>

      <section className="card space-y-3 p-6">
        <h2 className="font-semibold">📋 Status</h2>
        <ul className="space-y-2">
          <Check ok={hasKey}>Claude Code link key (BRAIN_API_KEY)</Check>
          <Check ok={apiConfigured()}>
            Claude API key (ANTHROPIC_API_KEY) — optional. Turns on in-app chat, Reflect, and agents working on their own (cheap with Haiku).
          </Check>
          <Check ok={githubConfigured()}>
            GitHub (GITHUB_TOKEN + GITHUB_REPO) — optional. Lets the in-app Builder edit the app&apos;s code. Claude Code can already edit code directly.
          </Check>
        </ul>
      </section>

      <section className="card space-y-4 p-6">
        <h2 className="font-semibold">🎨 Look</h2>
        <form action={updateSettings} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <div>
              <label className="label">App name</label>
              <input name="appName" className="input" defaultValue={settings.appName} />
            </div>
            <div>
              <label className="label">Accent color</label>
              <input name="accentColor" type="color" className="h-10 w-full cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900" defaultValue={settings.accentColor} />
            </div>
          </div>
          <div>
            <label className="label">Tagline</label>
            <input name="tagline" className="input" defaultValue={settings.tagline} />
          </div>
          <button className="btn-primary">Save</button>
        </form>
      </section>

      <section className="card space-y-3 p-6">
        <h2 className="font-semibold">📦 Training data</h2>
        <p className="text-sm text-zinc-400">
          Download your side of everything — your messages, corrections, review decisions and teachings — as a JSONL file you can use
          later to fine-tune your own model. Claude&apos;s replies are left out on purpose (check Anthropic&apos;s terms before training on them).
        </p>
        <a href="/api/export" className="btn-secondary">Download training data</a>
      </section>
    </div>
  );
}
