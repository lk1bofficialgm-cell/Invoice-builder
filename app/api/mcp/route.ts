// MCP server for this app. Claude Code connects here and becomes the engine:
// it plays your agents, reports what they're doing, saves files, and hands in
// work for your approval.
//
//   claude mcp add --transport http brain https://YOUR-APP/api/mcp \
//     --header "Authorization: Bearer $BRAIN_API_KEY"
//
// Stateless Streamable HTTP: each POST is one JSON-RPC message (or a batch)
// and gets a plain JSON reply.

import { timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import { askAgent, agentBrief, apiConfigured } from "@/lib/brain/run";
import { setStatus } from "@/lib/brain/presence";
import { submitReview } from "@/lib/brain/reviews";
import { getLearning, repairLearning } from "@/lib/brain/learning";
import { STATUSES, station } from "@/lib/brain/stations";
import { MEMORY_KINDS, MODELS, EFFORTS } from "@/lib/models";
import { getProject, saveFile, isTextMime, cleanPath } from "@/lib/files";
import { proposeSkill, skillFiles, skillName } from "@/lib/skills";

export const runtime = "nodejs";
export const maxDuration = 300;

type RpcRequest = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: any };
type Args = Record<string, any>;

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  ...(required.length ? { required } : {}),
});
const s = (description: string, extra: Record<string, unknown> = {}) => ({ type: "string", description, ...extra });

const TOOLS = [
  // --- agents ---
  { name: "list_agents", description: "List all agents with role, what they're doing now, and memory count.", inputSchema: obj({}) },
  {
    name: "learning_report",
    description: "Levels, XP and learning health checks for every agent (or one). Use it to see if agents are actually learning and what to fix. repair=true saves lost feedback as lessons and updates levels (never deletes).",
    inputSchema: obj({ agent: s("Agent name (optional)"), repair: { type: "boolean", description: "Fix what can be fixed automatically" } }),
  },
  {
    name: "become_agent",
    description:
      "Load an agent's full brief (personality, instructions, memories, shared brain, teammates). Call this before doing work as that agent, then act as them. Also marks them as thinking in the command base.",
    inputSchema: obj({ agent: s("Agent name"), task: s("Short description of the task you're starting") }, ["agent"]),
  },
  {
    name: "create_agent",
    description: "Create a new agent.",
    inputSchema: obj(
      {
        name: s("Name"),
        emoji: s("One emoji for its avatar"),
        role: s("One line: what it's for"),
        instructions: s("Personality, rules, how it works"),
        model: s("Claude model used for in-app chat", { enum: MODELS.map((m) => m.id) }),
        effort: s("Thinking effort for in-app chat", { enum: [...EFFORTS] }),
      },
      ["name", "role"],
    ),
  },
  {
    name: "update_agent",
    description: "Change an agent's settings. Only send what changes.",
    inputSchema: obj(
      {
        agent: s("Current name"),
        name: s("New name"),
        emoji: s("Emoji"),
        role: s("Role"),
        instructions: s("Instructions"),
        model: s("Model", { enum: MODELS.map((m) => m.id) }),
        effort: s("Effort", { enum: [...EFFORTS] }),
      },
      ["agent"],
    ),
  },
  {
    name: "link_agents",
    description: "Make two agents teammates.",
    inputSchema: obj({ agent: s("Agent name"), teammate: s("Other agent name") }, ["agent", "teammate"]),
  },

  // --- live status ---
  {
    name: "set_status",
    description: `Show what an agent is doing in the command base and add a line to its live log. Call it whenever the agent starts a new kind of step. Status moves the agent to a station: ${STATUSES.map((st) => `${st} = ${station(st).name}`).join(", ")}.`,
    inputSchema: obj(
      { agent: s("Agent name"), status: s("What kind of work", { enum: STATUSES }), detail: s("Short, specific: what exactly it's doing") },
      ["agent", "status", "detail"],
    ),
  },

  // --- memory ---
  {
    name: "remember",
    description: "Save a memory to an agent (or the shared brain if agent is left out). Use kind 'lesson' for corrections.",
    inputSchema: obj({ agent: s("Agent name"), content: s("The memory"), kind: s("Kind", { enum: [...MEMORY_KINDS] }) }, ["content"]),
  },
  {
    name: "get_memories",
    description: "Read an agent's memories with their ids, or the shared brain if agent is left out.",
    inputSchema: obj({ agent: s("Agent name") }),
  },
  { name: "forget", description: "Delete a memory by id.", inputSchema: obj({ memory_id: s("Memory id") }, ["memory_id"]) },

  // --- projects & files ---
  { name: "list_projects", description: "List projects (folders) with file counts.", inputSchema: obj({}) },
  {
    name: "create_project",
    description: "Create a project folder.",
    inputSchema: obj({ name: s("Project name"), description: s("What it is") }, ["name"]),
  },
  {
    name: "list_files",
    description: "List the files in a project.",
    inputSchema: obj({ project: s("Project name") }, ["project"]),
  },
  {
    name: "read_file",
    description: "Read a text file from a project.",
    inputSchema: obj({ project: s("Project name"), path: s("File path") }, ["project", "path"]),
  },
  {
    name: "save_file",
    description:
      "Save a file into a project folder (creates the project if needed). Text files: send content as text. Images and other binary files: send base64 and set encoding to 'base64'. Max 4 MB.",
    inputSchema: obj(
      {
        project: s("Project name"),
        path: s("File path inside the project, e.g. src/main.js or art/hero.png"),
        content: s("File contents"),
        encoding: s("text (default) or base64", { enum: ["text", "base64"] }),
        agent: s("Name of the agent who made it"),
      },
      ["project", "path", "content"],
    ),
  },

  // --- reviews ---
  {
    name: "submit_for_review",
    description:
      "Hand in work for the owner to approve. Shows up in the app's Review Bay. Then call check_review to see if it was approved or sent back with feedback; if sent back, redo the work using the feedback and submit again.",
    inputSchema: obj(
      {
        agent: s("Agent name"),
        project: s("Project name"),
        title: s("What this is"),
        summary: s("What you did and what to look at"),
        files: { type: "array", items: { type: "string" }, description: "File paths in the project to review" },
      },
      ["agent", "title", "summary"],
    ),
  },
  {
    name: "check_review",
    description: "Check a review. Waits up to ~45 seconds for the owner to decide. Returns pending, approved, or rejected with their feedback.",
    inputSchema: obj({ review_id: s("Review id from submit_for_review"), wait: { type: "boolean", description: "Wait for a decision (default true)" } }, ["review_id"]),
  },
  {
    name: "list_reviews",
    description: "List recent reviews and their status, optionally for one agent.",
    inputSchema: obj({ agent: s("Agent name"), status: s("Filter", { enum: ["pending", "approved", "rejected"] }) }),
  },

  // --- skills ---
  {
    name: "create_skill",
    description:
      "Turn something an agent learned into a reusable Claude skill (a SKILL.md). Do this when the agent figures out a repeatable way of doing a task, or the owner teaches a process. Same name again = a new version. It goes to the Review Bay; once approved, use install_skills to put it into Claude.",
    inputSchema: obj(
      {
        agent: s("Agent who learned it"),
        name: s("Short kebab-case name, e.g. pixel-sprite-style"),
        description: s("When Claude should use this skill — start with what it does, then 'Use when…'. Max 1024 chars."),
        instructions: s("The SKILL.md body in Markdown: steps, rules, examples, gotchas. Write it so any Claude can follow it."),
        extra_files: { type: "object", additionalProperties: { type: "string" }, description: "Optional extra text files in the skill folder, { path: contents }, e.g. templates or reference notes" },
      },
      ["agent", "name", "description", "instructions"],
    ),
  },
  {
    name: "list_skills",
    description: "List all skills with status (draft = waiting for approval, approved = ready to install).",
    inputSchema: obj({}),
  },
  {
    name: "get_skill",
    description: "Get one skill's full files.",
    inputSchema: obj({ name: s("Skill name") }, ["name"]),
  },
  {
    name: "install_skills",
    description:
      "Get every approved skill (or one) as files to write into Claude Code's skills folder (~/.claude/skills/<name>/). After calling this, write the files with your file tools so the skills are live in Claude Code.",
    inputSchema: obj({ name: s("Only this skill (optional)") }),
  },

  // --- connectors ---
  {
    name: "list_connections",
    description: "List connectors saved in the app (MCP servers and webhooks), with the command to add each MCP server to Claude Code.",
    inputSchema: obj({ include_tokens: { type: "boolean", description: "Include saved tokens in the commands (default false)" } }),
  },
  {
    name: "add_connection",
    description: "Save a connector in the app so agents running on the API can use it too (e.g. copy one of your Claude Code MCP servers over).",
    inputSchema: obj(
      { name: s("Name"), type: s("mcp or webhook", { enum: ["mcp", "webhook"] }), url: s("URL"), token: s("Bearer token (optional)"), notes: s("What it's for") },
      ["name", "type", "url"],
    ),
  },

  // --- optional API ---
  {
    name: "run_agent_on_api",
    description:
      "Have an agent do a task by itself on the Claude API (costs API credits; only works if the app has an API key). Useful to hand off cheap work to Haiku agents.",
    inputSchema: obj({ agent: s("Agent name"), message: s("The task"), conversation_id: s("Continue an earlier chat") }, ["agent", "message"]),
  },
];

const INSTRUCTIONS = `This is the owner's Brain: a sci-fi command base of AI agents they are training. You (Claude Code) are the engine that powers the agents.

How to work as an agent:
1. become_agent to load who they are and what they remember. Then act as that agent.
2. set_status every time the agent moves to a new kind of step (researching, coding, designing, writing, testing...). Be specific in detail. The owner is watching the base live.
3. Save the agent's work with save_file into a project folder.
4. When something is ready for the owner, submit_for_review, then check_review. If it's sent back, the feedback is already saved as a lesson; redo the work and resubmit.
5. Use remember when the owner teaches or corrects something.
6. When an agent works out a repeatable way to do something (or the owner teaches a process), capture it with create_skill. After the owner approves it, run install_skills and write the files so the skill is live in Claude Code. Tell the owner they can download it from the app's Skills page to add it to claude.ai.
7. When done, set_status to idle.

Connectors: list_connections shows connectors saved in the app with the command to add each to Claude Code (ask the owner before running it). add_connection saves one of your connectors into the app.`;

function authorized(req: Request) {
  const expected = process.env.BRAIN_API_KEY;
  if (!expected) return false;
  const header = req.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : new URL(req.url).searchParams.get("key") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function agentByName(name: unknown) {
  const n = String(name ?? "").trim();
  const a = await prisma.agent.findFirst({ where: { name: { equals: n, mode: "insensitive" } } });
  if (!a) throw new Error(`No agent named "${n}". Use list_agents to see them.`);
  return a;
}

async function projectByName(name: unknown, create = false) {
  const n = String(name ?? "").trim();
  if (!n) throw new Error("Project name is required");
  const p = await getProject(n);
  if (p) return p;
  if (create) return prisma.project.create({ data: { name: n } });
  throw new Error(`No project named "${n}". Use list_projects or create_project.`);
}

function pickEnum<T extends readonly string[]>(v: unknown, allowed: T): T[number] | undefined {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? v : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function callTool(name: string, a: Args): Promise<string> {
  switch (name) {
    case "list_agents": {
      const agents = await prisma.agent.findMany({
        include: { _count: { select: { memories: true } } },
        orderBy: { createdAt: "asc" },
      });
      if (!agents.length) return "No agents yet. Use create_agent.";
      return agents
        .map((x) => `${x.emoji} ${x.name} — ${x.role || "no role"} | now: ${x.status}${x.statusDetail ? ` (${x.statusDetail})` : ""} | ${x._count.memories} memories`)
        .join("\n");
    }
    case "become_agent": {
      const agent = await agentByName(a.agent);
      await setStatus(agent.id, "thinking", a.task ? `Starting: ${a.task}` : "Getting ready");
      return `${await agentBrief(agent.id)}\n\n---\nYou are now working as ${agent.name}. Remember to call set_status as you go.`;
    }
    case "create_agent": {
      const x = await prisma.agent.create({
        data: {
          name: String(a.name),
          emoji: a.emoji ? String(a.emoji) : "🤖",
          role: String(a.role ?? ""),
          instructions: String(a.instructions ?? ""),
          ...(pickEnum(a.model, MODELS.map((m) => m.id)) ? { model: a.model } : {}),
          ...(pickEnum(a.effort, EFFORTS) ? { effort: a.effort } : {}),
        },
      });
      return `Created ${x.emoji} ${x.name}. They're standing by in the Docking Bay.`;
    }
    case "update_agent": {
      const x = await agentByName(a.agent);
      const data: Args = {};
      for (const k of ["name", "emoji", "role", "instructions"]) if (typeof a[k] === "string") data[k] = a[k];
      if (pickEnum(a.model, MODELS.map((m) => m.id))) data.model = a.model;
      if (pickEnum(a.effort, EFFORTS)) data.effort = a.effort;
      await prisma.agent.update({ where: { id: x.id }, data });
      return `Updated ${x.name}.`;
    }
    case "link_agents": {
      const x = await agentByName(a.agent);
      const y = await agentByName(a.teammate);
      await prisma.agent.update({ where: { id: x.id }, data: { teammates: { connect: { id: y.id } } } });
      await prisma.agent.update({ where: { id: y.id }, data: { teammates: { connect: { id: x.id } } } });
      return `${x.name} and ${y.name} are now teammates.`;
    }
    case "set_status": {
      const x = await agentByName(a.agent);
      const st = await setStatus(x.id, String(a.status), String(a.detail ?? ""));
      return `${x.name} → ${station(st).name}`;
    }
    case "remember": {
      const x = a.agent ? await agentByName(a.agent) : null;
      await prisma.memory.create({
        data: { agentId: x?.id ?? null, content: String(a.content ?? ""), kind: pickEnum(a.kind, MEMORY_KINDS) ?? "fact", source: "agent" },
      });
      return `Saved to ${x ? x.name : "the shared brain"}.`;
    }
    case "get_memories": {
      const x = a.agent ? await agentByName(a.agent) : null;
      const rows = await prisma.memory.findMany({ where: { agentId: x?.id ?? null }, orderBy: { createdAt: "desc" }, take: 200 });
      if (x) await prisma.agent.update({ where: { id: x.id }, data: { recallCount: { increment: 1 }, lastRecallAt: new Date() } });
      return rows.length ? rows.map((m) => `[${m.id}] (${m.kind}) ${m.content}`).join("\n") : "No memories.";
    }
    case "forget": {
      const r = await prisma.memory.deleteMany({ where: { id: String(a.memory_id) } });
      return r.count ? "Forgotten." : "No such memory.";
    }
    case "list_projects": {
      const ps = await prisma.project.findMany({ include: { _count: { select: { files: true } } }, orderBy: { updatedAt: "desc" } });
      return ps.length ? ps.map((p) => `📁 ${p.name} — ${p._count.files} files${p.description ? ` — ${p.description}` : ""}`).join("\n") : "No projects yet.";
    }
    case "create_project": {
      const p = await prisma.project.create({ data: { name: String(a.name), description: String(a.description ?? "") } });
      return `Created project ${p.name}.`;
    }
    case "list_files": {
      const p = await projectByName(a.project);
      const files = await prisma.projectFile.findMany({ where: { projectId: p.id }, orderBy: { path: "asc" } });
      return files.length ? files.map((f) => `${f.path} (${f.mime}, ${f.size} bytes, v${f.version})`).join("\n") : "Folder is empty.";
    }
    case "read_file": {
      const p = await projectByName(a.project);
      const f = await prisma.projectFile.findUnique({ where: { projectId_path: { projectId: p.id, path: cleanPath(String(a.path)) } } });
      if (!f) throw new Error("File not found");
      if (f.text !== null) return f.text;
      return `(binary file: ${f.mime}, ${f.size} bytes — open it in the app)`;
    }
    case "save_file": {
      const p = await projectByName(a.project, true);
      const agent = a.agent ? await agentByName(a.agent) : null;
      const content = String(a.content ?? "");
      const isB64 = a.encoding === "base64";
      const path = String(a.path);
      const data = isB64 ? Buffer.from(content, "base64") : undefined;
      const f = await saveFile({
        projectId: p.id,
        path,
        agentId: agent?.id,
        ...(isB64 ? { data } : { text: content }),
      });
      // Text-like files sent as base64 are stored as text so they stay readable.
      if (isB64 && isTextMime(f.mime) && data) {
        await saveFile({ projectId: p.id, path, agentId: agent?.id, text: data.toString("utf8") });
      }
      return `Saved ${p.name}/${f.path} (v${f.version}).`;
    }
    case "submit_for_review": {
      const agent = await agentByName(a.agent);
      const p = a.project ? await projectByName(a.project, true) : null;
      const r = await submitReview({
        agentId: agent.id,
        projectId: p?.id,
        title: String(a.title ?? "Untitled"),
        summary: String(a.summary ?? ""),
        filePaths: Array.isArray(a.files) ? a.files.map((x: unknown) => cleanPath(String(x))) : [],
      });
      return `Submitted for review. review_id: ${r.id}. ${agent.name} is waiting in the Review Bay. Call check_review to get the owner's decision.`;
    }
    case "check_review": {
      const id = String(a.review_id);
      const deadline = Date.now() + (a.wait === false ? 0 : 45_000);
      while (true) {
        const r = await prisma.review.findUnique({ where: { id } });
        if (!r) throw new Error("No such review");
        if (r.status !== "pending") {
          return r.status === "approved"
            ? `APPROVED ✅${r.feedback ? ` Owner said: ${r.feedback}` : ""}`
            : `SENT BACK ❌ Owner's feedback: ${r.feedback || "(no reason given — ask them what to change)"}\nThis was saved as a lesson. Redo the work and submit again.`;
        }
        if (Date.now() >= deadline) return "Still pending — the owner hasn't decided yet. Check again in a bit or keep working on something else.";
        await sleep(3000);
      }
    }
    case "learning_report": {
      const fixed = a.repair === true ? await repairLearning() : 0;
      const { agents, system } = await getLearning();
      const want = a.agent ? String(a.agent).toLowerCase() : null;
      const mark = { ok: "OK", warn: "CHECK", bad: "PROBLEM" } as const;
      const lines = [
        ...(a.repair === true ? [`Repair: saved ${fixed} lost lesson(s).`] : []),
        "SYSTEM: " + system.map((c) => `${c.label} ${mark[c.state]}${c.state !== "ok" ? ` (${c.detail})` : ""}`).join(" · "),
      ];
      for (const l of agents.filter((x) => !want || x.name.toLowerCase() === want)) {
        lines.push(`\n${l.name}: LV ${l.level} ${l.rank} · ${l.xp} XP (+${l.xpWeek} this week) · ${mark[l.health]}`);
        lines.push("  XP from: " + l.breakdown.filter((b) => b.count).map((b) => `${b.label} ×${b.count}`).join(", ") || "  XP from: nothing yet");
        for (const c of l.checks) lines.push(`  [${mark[c.state]}] ${c.label}: ${c.detail}${c.fix && c.state !== "ok" ? ` → ${c.fix}` : ""}`);
      }
      return lines.join("\n");
    }
    case "list_reviews": {
      const x = a.agent ? await agentByName(a.agent) : null;
      const status = pickEnum(a.status, ["pending", "approved", "rejected"] as const);
      const rows = await prisma.review.findMany({
        where: { ...(x ? { agentId: x.id } : {}), ...(status ? { status } : {}) },
        include: { agent: true },
        orderBy: { createdAt: "desc" },
        take: 30,
      });
      return rows.length
        ? rows.map((r) => `[${r.id}] ${r.status.toUpperCase()} — ${r.agent.name}: ${r.title}${r.feedback ? ` — "${r.feedback}"` : ""}`).join("\n")
        : "No reviews.";
    }
    case "create_skill": {
      const agent = await agentByName(a.agent);
      const extra: Record<string, string> = {};
      if (a.extra_files && typeof a.extra_files === "object") {
        for (const [k, v] of Object.entries(a.extra_files)) if (typeof v === "string") extra[k] = v;
      }
      const { skill, review } = await proposeSkill({
        agentId: agent.id,
        name: String(a.name ?? ""),
        description: String(a.description ?? ""),
        instructions: String(a.instructions ?? ""),
        extraFiles: extra,
      });
      return `Skill "${skill.name}" v${skill.version} is in the Review Bay (review_id: ${review.id}). Use check_review; once approved, call install_skills.`;
    }
    case "list_skills": {
      const rows = await prisma.skill.findMany({ include: { agent: true }, orderBy: { name: "asc" } });
      return rows.length
        ? rows.map((k) => `${k.status === "approved" ? "✅" : "📝"} ${k.name} v${k.version} (${k.status})${k.agent ? ` by ${k.agent.name}` : ""} — ${k.description}`).join("\n")
        : "No skills yet.";
    }
    case "get_skill": {
      const k = await prisma.skill.findUnique({ where: { name: skillName(String(a.name ?? "")) } });
      if (!k) throw new Error("No such skill");
      return Object.entries(skillFiles(k)).map(([p, t]) => `=== ${p} ===\n${t}`).join("\n\n");
    }
    case "install_skills": {
      const rows = await prisma.skill.findMany({
        where: { status: "approved", ...(a.name ? { name: skillName(String(a.name)) } : {}) },
        orderBy: { name: "asc" },
      });
      if (!rows.length) return "No approved skills to install yet.";
      const parts = rows.flatMap((k) =>
        Object.entries(skillFiles(k)).map(([p, t]) => `=== ~/.claude/skills/${k.name}/${p} ===\n${t}`),
      );
      return `Write each file below to the path shown (create folders as needed). If a skill folder already exists and differs in ways that look hand-edited, ask the owner before overwriting.\n\n${parts.join("\n\n")}`;
    }
    case "list_connections": {
      const rows = await prisma.connection.findMany({ include: { agents: true }, orderBy: { name: "asc" } });
      if (!rows.length) return "No connections saved in the app.";
      return rows
        .map((c) => {
          const token = c.token ? (a.include_tokens ? c.token : "<saved token — call with include_tokens: true>") : null;
          const cmd =
            c.type === "mcp"
              ? `claude mcp add --transport http --scope user ${skillName(c.name)} ${c.url}${token ? ` --header "Authorization: Bearer ${token}"` : ""}`
              : "(webhook — used by API agents via call_webhook)";
          return `${c.enabled ? "🟢" : "⚪"} ${c.name} [${c.type}] ${c.url}\n   used by: ${c.agents.map((x) => x.name).join(", ") || "nobody"}${c.notes ? `\n   notes: ${c.notes}` : ""}\n   ${cmd}`;
        })
        .join("\n");
    }
    case "add_connection": {
      const c = await prisma.connection.create({
        data: {
          name: String(a.name),
          type: a.type === "webhook" ? "webhook" : "mcp",
          url: String(a.url),
          token: a.token ? String(a.token) : null,
          notes: String(a.notes ?? ""),
        },
      });
      return `Saved connector "${c.name}" in the app. Give it to agents on their Train page.`;
    }
    case "run_agent_on_api": {
      if (!apiConfigured()) return "The app has no Claude API key yet, so agents can't run on their own. Do the work yourself with become_agent instead.";
      const x = await agentByName(a.agent);
      const r = await askAgent(x.id, String(a.message ?? ""), a.conversation_id ?? null);
      return `${r.text || "(no text reply)"}${r.errors.length ? `\nErrors: ${r.errors.join("; ")}` : ""}\n[conversation_id: ${r.conversationId}]`;
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

async function handle(msg: RpcRequest) {
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  if (msg.id === undefined || msg.id === null) return null; // notification

  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: msg.params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "brain", version: "2.0.0" },
        instructions: INSTRUCTIONS,
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call":
      try {
        return reply({ content: [{ type: "text", text: await callTool(msg.params?.name, msg.params?.arguments ?? {}) }] });
      } catch (e) {
        return reply({ content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true });
      }
    default:
      return { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
  }
}

export async function POST(req: Request) {
  if (!authorized(req)) {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } }, { status: 401 });
  }
  let body: RpcRequest | RpcRequest[];
  try {
    body = await req.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(handle))).filter(Boolean);
    return out.length ? Response.json(out) : new Response(null, { status: 202 });
  }
  const out = await handle(body);
  return out ? Response.json(out) : new Response(null, { status: 202 });
}

export async function GET() {
  return new Response("This MCP server does not offer a GET stream.", { status: 405, headers: { Allow: "POST" } });
}
