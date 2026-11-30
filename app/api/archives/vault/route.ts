import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { zip } from "@/lib/skills";

export const dynamic = "force-dynamic";

const safe = (s: string) => s.replace(/[\\/:*?"<>|#^[\]]+/g, "-").trim() || "untitled";
const d = (x: Date) => x.toISOString().slice(0, 10);

// Download everything as an Obsidian vault: one note per agent, linked together.
export async function GET() {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  const [agents, shared, plans, biz] = await Promise.all([
    prisma.agent.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        memories: { orderBy: { createdAt: "asc" } },
        activities: { orderBy: { createdAt: "desc" }, take: 300 },
        thoughts: { where: { kind: { not: "status" } }, orderBy: { createdAt: "desc" }, take: 300 },
        reviews: { orderBy: { createdAt: "desc" } },
        skills: true,
        teammates: true,
        businesses: true,
      },
    }),
    prisma.memory.findMany({ where: { agentId: null }, orderBy: { createdAt: "asc" } }),
    prisma.plan.findMany({ include: { agent: true, business: true }, orderBy: { createdAt: "desc" } }),
    prisma.business.findMany({ include: { crew: true } }),
  ]);
  const files: Record<string, string> = {};
  const root = "Brain Vault";
  files[`${root}/Home.md`] = `# Brain\n\nExported ${new Date().toISOString()}\n\n## Agents\n${agents.map((a) => `- [[${safe(a.name)}]]`).join("\n")}\n\n## Businesses\n${biz.map((b) => `- [[${safe(b.name)}]]`).join("\n") || "- none"}\n\n- [[Shared brain]]\n- [[War Room]]\n`;
  for (const a of agents) {
    files[`${root}/Agents/${safe(a.name)}.md`] = [
      `---\nrole: "${a.role.replace(/"/g, "'")}"\nlevel: ${a.level}\ntags: [agent]\n---`,
      `# ${a.emoji} ${a.name}\n\n${a.role}`,
      a.instructions ? `## Instructions\n${a.instructions}` : "",
      `## Teammates\n${a.teammates.map((t) => `- [[${safe(t.name)}]]`).join("\n") || "- none"}`,
      `## Businesses\n${a.businesses.map((b) => `- [[${safe(b.name)}]]`).join("\n") || "- none"}`,
      `## Memories\n${a.memories.map((m) => `- ${d(m.createdAt)} **${m.kind}** ${m.content}`).join("\n") || "- none"}`,
      `## Skills\n${a.skills.map((k) => `- /${k.name} (${k.status}): ${k.description}`).join("\n") || "- none"}`,
      `## Reviews\n${a.reviews.map((r) => `- ${d(r.createdAt)} ${r.status}: ${r.title}${r.feedback ? ` — ${r.feedback}` : ""}`).join("\n") || "- none"}`,
      `## Thoughts\n${a.thoughts.map((t) => `- ${t.createdAt.toISOString().slice(0, 16)} (${t.kind}) ${t.text.replace(/\n+/g, " ")}`).join("\n") || "- none"}`,
      `## Activity\n${a.activities.map((t) => `- ${t.createdAt.toISOString().slice(0, 16)} ${t.text}`).join("\n")}`,
    ].filter(Boolean).join("\n\n");
  }
  for (const b of biz) {
    files[`${root}/Businesses/${safe(b.name)}.md`] = `---\ntags: [business]\nstatus: ${b.status}\n---\n# ${b.name}\n\n${b.kind}\n\n${b.description}\n\n${b.url}\n\n## Crew\n${b.crew.map((c) => `- [[${safe(c.name)}]]`).join("\n") || "- none"}\n`;
  }
  files[`${root}/Shared brain.md`] = `# Shared brain\n\n${shared.map((m) => `- ${d(m.createdAt)} **${m.kind}** ${m.content}`).join("\n") || "- none"}\n`;
  files[`${root}/War Room.md`] = `# War Room\n\n${plans.map((p) => `- ${d(p.createdAt)} **${p.verdict}** (${p.status}) ${p.title}${p.note ? ` — ${p.note}` : ""}${p.agent ? ` · [[${safe(p.agent.name)}]]` : ""}${p.business ? ` · [[${safe(p.business.name)}]]` : ""}`).join("\n") || "- none"}\n`;
  return new Response(new Uint8Array(zip(files)), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="brain-vault.zip"` },
  });
}
