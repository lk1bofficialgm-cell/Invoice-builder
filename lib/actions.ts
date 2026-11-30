"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "./prisma";
import { requireAuth } from "./auth";
import { MEMORY_KINDS, MODELS, EFFORTS } from "./models";
import { saveFile, guessMime, isTextMime } from "./files";
import { decideReview } from "./brain/reviews";
import { snapshotAgent, restoreSnapshot } from "./brain/backup";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const pick = <T extends readonly string[]>(v: string, allowed: T, fallback: T[number]) =>
  (allowed as readonly string[]).includes(v) ? v : fallback;

function agentData(f: FormData) {
  return {
    name: str(f, "name") || "Unnamed",
    emoji: str(f, "emoji") || "🤖",
    role: str(f, "role"),
    instructions: str(f, "instructions"),
    model: pick(str(f, "model"), MODELS.map((m) => m.id), "claude-haiku-5-5"),
    effort: pick(str(f, "effort"), EFFORTS, "medium"),
  };
}

export async function createAgent(f: FormData) {
  await requireAuth();
  const a = await prisma.agent.create({ data: agentData(f) });
  revalidatePath("/", "layout");
  redirect(`/agents/${a.id}/chat`);
}

export async function updateAgent(id: string, f: FormData) {
  await requireAuth();
  await prisma.agent.update({ where: { id }, data: agentData(f) });
  revalidatePath("/", "layout");
}

export async function deleteAgent(id: string) {
  await requireAuth();
  await prisma.agent.delete({ where: { id } });
  revalidatePath("/", "layout");
  redirect("/");
}

export async function setLinks(id: string, f: FormData) {
  await requireAuth();
  const connections = f.getAll("connections").map(String);
  const teammates = f.getAll("teammates").map(String).filter((t) => t !== id);
  const before = await prisma.agent.findUnique({ where: { id }, include: { teammates: true } });
  await prisma.agent.update({
    where: { id },
    data: {
      connections: { set: connections.map((c) => ({ id: c })) },
      teammates: { set: teammates.map((t) => ({ id: t })) },
    },
  });
  // Teammates go both ways.
  for (const t of teammates) {
    await prisma.agent.update({ where: { id: t }, data: { teammates: { connect: { id } } } });
  }
  for (const old of before?.teammates ?? []) {
    if (!teammates.includes(old.id)) {
      await prisma.agent.update({ where: { id: old.id }, data: { teammates: { disconnect: { id } } } });
    }
  }
  revalidatePath("/", "layout");
}

export async function addMemory(agentId: string | null, f: FormData) {
  await requireAuth();
  const content = str(f, "content");
  if (!content) return;
  await prisma.memory.create({
    data: { agentId, content, kind: pick(str(f, "kind"), MEMORY_KINDS, "fact"), source: "user" },
  });
  revalidatePath("/", "layout");
}

/** Called from the chat "Teach" box. */
export async function teach(agentId: string, content: string) {
  await requireAuth();
  if (!content.trim()) return;
  await prisma.memory.create({ data: { agentId, content: content.trim(), kind: "lesson", source: "user" } });
  revalidatePath(`/agents/${agentId}`);
}

export async function deleteMemory(id: string) {
  await requireAuth();
  await prisma.memory.delete({ where: { id } });
  revalidatePath("/", "layout");
}

export async function createConnection(f: FormData) {
  await requireAuth();
  await prisma.connection.create({
    data: {
      name: str(f, "name"),
      type: str(f, "type") === "webhook" ? "webhook" : "mcp",
      url: str(f, "url"),
      token: str(f, "token") || null,
      notes: str(f, "notes"),
    },
  });
  revalidatePath("/connections");
}

export async function toggleConnection(id: string) {
  await requireAuth();
  const c = await prisma.connection.findUnique({ where: { id } });
  if (c) await prisma.connection.update({ where: { id }, data: { enabled: !c.enabled } });
  revalidatePath("/connections");
}

export async function deleteConnection(id: string) {
  await requireAuth();
  await prisma.connection.delete({ where: { id } });
  revalidatePath("/connections");
}

export async function deleteConversation(id: string, agentId: string) {
  await requireAuth();
  await prisma.conversation.delete({ where: { id } });
  revalidatePath(`/agents/${agentId}/chat`);
  redirect(`/agents/${agentId}/chat`);
}

export async function updateSettings(f: FormData) {
  await requireAuth();
  const accent = str(f, "accentColor");
  await prisma.appSettings.upsert({
    where: { id: "app" },
    create: { id: "app" },
    update: {
      appName: str(f, "appName") || "Brain",
      tagline: str(f, "tagline"),
      ...(/^#[0-9a-fA-F]{6}$/.test(accent) ? { accentColor: accent } : {}),
    },
  });
  revalidatePath("/", "layout");
}

// ---------- Projects, files, reviews ----------

export async function createProject(f: FormData) {
  await requireAuth();
  const p = await prisma.project.create({ data: { name: str(f, "name"), description: str(f, "description") } });
  redirect(`/projects/${p.id}`);
}

export async function uploadFiles(projectId: string, f: FormData) {
  await requireAuth();
  const folder = str(f, "folder");
  for (const item of f.getAll("files")) {
    if (!(item instanceof File) || !item.size) continue;
    const path = folder ? `${folder}/${item.name}` : item.name;
    const mime = item.type || guessMime(item.name);
    const buf = Buffer.from(await item.arrayBuffer());
    await saveFile(isTextMime(mime) ? { projectId, path, mime, text: buf.toString("utf8") } : { projectId, path, mime, data: buf });
  }
  revalidatePath(`/projects/${projectId}`);
}

export async function deleteFile(id: string, projectId: string) {
  await requireAuth();
  await prisma.projectFile.delete({ where: { id } });
  revalidatePath(`/projects/${projectId}`);
}

export async function deleteProject(id: string) {
  await requireAuth();
  await prisma.project.delete({ where: { id } });
  redirect("/projects");
}

export async function decide(id: string, approve: boolean, f: FormData) {
  await requireAuth();
  await decideReview(id, approve, str(f, "feedback"));
  revalidatePath("/", "layout");
}

// ---------- Skills ----------

export async function updateSkill(id: string, f: FormData) {
  await requireAuth();
  await prisma.skill.update({
    where: { id },
    data: { description: str(f, "description"), instructions: String(f.get("instructions") ?? ""), version: { increment: 1 } },
  });
  revalidatePath(`/skills/${id}`);
}

export async function setSkillStatus(id: string, status: "draft" | "approved") {
  await requireAuth();
  await prisma.skill.update({ where: { id }, data: { status } });
  revalidatePath("/skills");
  revalidatePath(`/skills/${id}`);
}

export async function deleteSkill(id: string) {
  await requireAuth();
  await prisma.skill.delete({ where: { id } });
  redirect("/skills");
}

// ---------- agent backups ----------
export async function backupAgent(agentId: string) {
  await requireAuth();
  await snapshotAgent(agentId, "manual");
  revalidatePath(`/agents/${agentId}`);
}
export async function restoreAgent(snapshotId: string, agentId: string) {
  await requireAuth();
  await restoreSnapshot(snapshotId);
  revalidatePath(`/agents/${agentId}`);
}
