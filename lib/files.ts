import { prisma } from "./prisma";

const TEXT_EXT = /\.(txt|md|json|js|jsx|ts|tsx|css|scss|html|htm|xml|svg|csv|yml|yaml|toml|py|rb|go|rs|java|c|cpp|h|sh|sql|env\.example|gd|lua|cs)$/i;

const MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  svg: "image/svg+xml", mp3: "audio/mpeg", wav: "audio/wav", mp4: "video/mp4", pdf: "application/pdf",
  json: "application/json", html: "text/html", css: "text/css", js: "text/javascript", md: "text/markdown",
};

export const MAX_FILE_BYTES = 4 * 1024 * 1024; // keep the database small

export function guessMime(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return MIME[ext] ?? (TEXT_EXT.test(path) ? "text/plain" : "application/octet-stream");
}

export function isTextMime(mime: string) {
  return mime.startsWith("text/") || mime === "application/json" || mime === "image/svg+xml";
}

export function cleanPath(p: string) {
  const parts = p.replace(/\\/g, "/").split("/").map((s) => s.trim()).filter((s) => s && s !== "." && s !== "..");
  return parts.join("/").slice(0, 300);
}

export async function getProject(nameOrId: string) {
  return prisma.project.findFirst({
    where: { OR: [{ id: nameOrId }, { name: { equals: nameOrId, mode: "insensitive" } }] },
  });
}

/** Create or replace a file in a project. Bumps the version if it already exists. */
export async function saveFile(opts: {
  projectId: string;
  path: string;
  text?: string;
  data?: Buffer;
  mime?: string;
  agentId?: string | null;
}) {
  const path = cleanPath(opts.path);
  if (!path) throw new Error("File path is empty");
  const mime = opts.mime || guessMime(path);
  const size = opts.data ? opts.data.length : Buffer.byteLength(opts.text ?? "", "utf8");
  if (size > MAX_FILE_BYTES) throw new Error(`File is too big (${Math.round(size / 1024)} KB). Limit is 4 MB.`);
  const body = opts.data ? { data: opts.data, text: null } : { text: opts.text ?? "", data: null };
  const file = await prisma.projectFile.upsert({
    where: { projectId_path: { projectId: opts.projectId, path } },
    create: { projectId: opts.projectId, path, mime, size, agentId: opts.agentId ?? null, ...body },
    update: { mime, size, agentId: opts.agentId ?? null, version: { increment: 1 }, ...body },
  });
  await prisma.project.update({ where: { id: opts.projectId }, data: { updatedAt: new Date() } });
  return file;
}
