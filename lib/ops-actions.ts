"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "./prisma";
import { requireAuth } from "./auth";
import { logMoney, toCents } from "./brain/ops";
import { saveFile, guessMime, isTextMime, getProject } from "./files";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = () => revalidatePath("/", "layout");

// ---------- Factory ----------
export async function addBusiness(f: FormData) {
  await requireAuth();
  const crew = f.getAll("crew").map(String);
  await prisma.business.create({
    data: {
      name: str(f, "name") || "New business", kind: str(f, "kind"), description: str(f, "description"), url: str(f, "url"),
      crew: { connect: crew.map((id) => ({ id })) },
    },
  });
  done();
}

export async function updateBusiness(id: string, f: FormData) {
  await requireAuth();
  const crew = f.getAll("crew").map(String);
  const status = ["active", "paused", "stopped"].includes(str(f, "status")) ? str(f, "status") : "active";
  await prisma.business.update({ where: { id }, data: { status, url: str(f, "url"), crew: { set: crew.map((c) => ({ id: c })) } } });
  done();
}

export async function deleteBusiness(id: string) {
  await requireAuth();
  await prisma.business.delete({ where: { id } });
  done();
}

// ---------- Treasury ----------
export async function addMoney(f: FormData) {
  await requireAuth();
  const kind = str(f, "kind"); // income | cost | monthly
  const abs = Math.abs(toCents(str(f, "amount")));
  if (!abs) return;
  await logMoney({
    amountCents: kind === "income" ? abs : -abs,
    businessId: str(f, "businessId") || null,
    agentId: str(f, "agentId") || null,
    category: str(f, "category") || (kind === "income" ? "sales" : kind === "monthly" ? "subscription" : "cost"),
    note: str(f, "note"),
    monthly: kind === "monthly",
    at: str(f, "date") ? new Date(str(f, "date")) : undefined,
  });
  done();
}

export async function deleteEntry(id: string) {
  await requireAuth();
  await prisma.ledgerEntry.delete({ where: { id } }); // its bank payouts go with it
  done();
}

// ---------- Comms ----------
export async function addInboxMessage(f: FormData) {
  await requireAuth();
  const body = str(f, "body");
  if (!body) return;
  await prisma.inboxMessage.create({
    data: { channel: str(f, "channel") || "other", sender: str(f, "sender"), subject: str(f, "subject"), body, businessId: str(f, "businessId") || null },
  });
  done();
}

export async function saveDraft(id: string, f: FormData) {
  await requireAuth();
  await prisma.inboxMessage.update({ where: { id }, data: { draft: str(f, "draft"), status: str(f, "draft") ? "drafted" : "new" } });
  done();
}

export async function setMessageStatus(id: string, status: "done" | "ignored" | "new") {
  await requireAuth();
  await prisma.inboxMessage.update({ where: { id }, data: { status } });
  done();
}

// ---------- Publishing ----------
export async function addPost(f: FormData) {
  await requireAuth();
  let filePath = "";
  const file = f.get("file");
  if (file instanceof File && file.size) {
    const project = (await getProject("Publishing")) ?? (await prisma.project.create({ data: { name: "Publishing", description: "Content for the Publishing Bay" } }));
    const mime = file.type || guessMime(file.name);
    const buf = Buffer.from(await file.arrayBuffer());
    filePath = `uploads/${Date.now()}-${file.name}`;
    await saveFile(isTextMime(mime) ? { projectId: project.id, path: filePath, mime, text: buf.toString("utf8") } : { projectId: project.id, path: filePath, mime, data: buf });
  }
  const when = str(f, "when") ? new Date(str(f, "when")) : null;
  await prisma.post.create({
    data: {
      title: str(f, "title") || (file instanceof File && file.name) || "Untitled",
      channel: str(f, "channel") || "tiktok", caption: str(f, "caption"), filePath,
      scheduledAt: when, status: when ? "scheduled" : "draft", businessId: str(f, "businessId") || null,
    },
  });
  done();
}

export async function setPostStatus(id: string, status: "posted" | "scheduled" | "draft") {
  await requireAuth();
  await prisma.post.update({ where: { id }, data: { status } });
  done();
}

export async function deletePost(id: string) {
  await requireAuth();
  await prisma.post.delete({ where: { id } });
  done();
}

// ---------- War room ----------
export async function addPlanAction(f: FormData) {
  await requireAuth();
  const verdict = ["keep", "watch", "pivot", "start"].includes(str(f, "verdict")) ? str(f, "verdict") : "watch";
  if (!str(f, "title")) return;
  await prisma.plan.create({ data: { verdict, title: str(f, "title"), note: str(f, "note"), businessId: str(f, "businessId") || null } });
  done();
}

export async function setPlanStatus(id: string, status: "done" | "dropped" | "open") {
  await requireAuth();
  await prisma.plan.update({ where: { id }, data: { status } });
  done();
}
