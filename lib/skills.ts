import { deflateRawSync } from "zlib";
import { prisma } from "./prisma";
import { submitReview } from "./brain/reviews";
import { cleanPath } from "./files";

export function skillName(raw: string) {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "skill";
}

type SkillLike = { name: string; description: string; instructions: string; extraFiles: unknown };

/** The SKILL.md file Claude reads. */
export function skillMd(s: SkillLike) {
  const desc = s.description.replace(/\s+/g, " ").trim().slice(0, 1024);
  return `---\nname: ${s.name}\ndescription: ${JSON.stringify(desc)}\n---\n\n${s.instructions.trim()}\n`;
}

/** Every file in the skill folder, as { path: text }. */
export function skillFiles(s: SkillLike): Record<string, string> {
  const extra = (s.extraFiles ?? {}) as Record<string, string>;
  const out: Record<string, string> = { "SKILL.md": skillMd(s) };
  for (const [p, text] of Object.entries(extra)) {
    const path = cleanPath(p);
    if (path && path !== "SKILL.md" && typeof text === "string") out[path] = text;
  }
  return out;
}

/** An agent writes (or improves) a skill. It goes to the Review Bay before it can be installed. */
export async function proposeSkill(opts: {
  agentId: string;
  name: string;
  description: string;
  instructions: string;
  extraFiles?: Record<string, string>;
}) {
  const name = skillName(opts.name);
  const existing = await prisma.skill.findUnique({ where: { name } });
  const data = {
    description: opts.description.trim(),
    instructions: opts.instructions.trim(),
    extraFiles: opts.extraFiles ?? {},
    agentId: opts.agentId,
  };
  const skill = existing
    ? await prisma.skill.update({ where: { name }, data: { ...data, status: "draft", version: { increment: 1 } } })
    : await prisma.skill.create({ data: { name, ...data } });
  const review = await submitReview({
    agentId: opts.agentId,
    skillId: skill.id,
    title: `${existing ? "Updated" : "New"} skill: ${name} (v${skill.version})`,
    summary: data.description,
    filePaths: [],
  });
  return { skill, review };
}

// ---------- tiny .zip writer (for uploading skills to claude.ai) ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files: Record<string, string>) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = Buffer.from(path, "utf8");
    const raw = Buffer.from(text, "utf8");
    const data = deflateRawSync(raw);
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // utf-8 names
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
