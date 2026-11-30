import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { MEMORY_KINDS, MODELS, EFFORTS } from "@/lib/models";
import * as github from "@/lib/github";
import { askAgentOnce } from "./run";
import { proposeSkill } from "@/lib/skills";
import * as gameGh from "@/lib/github-game";
import { engineBoard, engineTask } from "./engine";

export type ToolContext = { agentId: string; agentName: string };

type ToolDef = {
  name: string;
  description: string;
  schema: z.ZodObject<z.ZodRawShape>;
  run: (input: any, ctx: ToolContext) => Promise<string>;
};

function tool<S extends z.ZodObject<z.ZodRawShape>>(
  name: string,
  description: string,
  schema: S,
  run: (input: z.infer<S>, ctx: ToolContext) => Promise<string>,
): ToolDef {
  return { name, description, schema, run };
}

const kind = z.enum(MEMORY_KINDS);

async function findAgent(name: string) {
  const agent = await prisma.agent.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
  });
  if (!agent) throw new Error(`No agent named "${name}"`);
  return agent;
}

async function findConnection(name: string) {
  const c = await prisma.connection.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
  });
  if (!c) throw new Error(`No connection named "${name}"`);
  return c;
}

// ---------- Tools every agent gets ----------

const memoryTools: ToolDef[] = [
  tool(
    "remember",
    "Save something to your long-term memory so you know it in future chats. Call this when the user teaches you something, corrects you, states a preference, or when you learn a fact worth keeping. Keep each memory short and self-contained.",
    z.object({
      content: z.string().describe("The thing to remember, written as a clear standalone note"),
      kind: kind.describe("fact | lesson (a correction or how to do better) | skill | preference"),
      shared: z.boolean().optional().describe("true = save to the shared brain so every agent knows it"),
    }),
    async (input, ctx) => {
      const m = await prisma.memory.create({
        data: {
          agentId: input.shared ? null : ctx.agentId,
          content: input.content,
          kind: input.kind,
          source: "agent",
        },
      });
      return `Saved memory ${m.id}${input.shared ? " to the shared brain" : ""}.`;
    },
  ),
  tool(
    "recall",
    "Search your memories (and the shared brain) by keyword. Use it when you need something you may have learned, including things saved after this chat started.",
    z.object({ query: z.string().describe("Word or phrase to search for") }),
    async (input, ctx) => {
      const rows = await prisma.memory.findMany({
        where: {
          OR: [{ agentId: ctx.agentId }, { agentId: null }],
          content: { contains: input.query, mode: "insensitive" },
        },
        orderBy: { createdAt: "desc" },
        take: 25,
      });
      if (!rows.length) return "No matching memories.";
      return rows.map((m) => `[${m.id}] (${m.kind}${m.agentId ? "" : ", shared"}) ${m.content}`).join("\n");
    },
  ),
  tool(
    "create_skill",
    "Turn a repeatable way of doing something into a Claude skill (SKILL.md). Use it when you work out a reliable process or the owner teaches you one. The owner approves it in the Review Bay, then it can be installed into Claude.",
    z.object({
      name: z.string().describe("Short kebab-case name"),
      description: z.string().describe("What it does, then 'Use when…'"),
      instructions: z.string().describe("Markdown steps, rules, and examples any Claude can follow"),
    }),
    async (input, ctx) => {
      const { skill } = await proposeSkill({ agentId: ctx.agentId, ...input });
      return `Skill "${skill.name}" v${skill.version} sent to the Review Bay for approval.`;
    },
  ),
  tool(
    "forget",
    "Delete one of your memories by its id, when it is wrong or out of date.",
    z.object({ memory_id: z.string() }),
    async (input, ctx) => {
      const r = await prisma.memory.deleteMany({
        where: { id: input.memory_id, OR: [{ agentId: ctx.agentId }, { agentId: null }] },
      });
      return r.count ? "Memory deleted." : "No such memory.";
    },
  ),
];

const teammateTool = tool(
  "ask_teammate",
  "Ask one of your teammate agents a question and get their answer. Use it when a teammate's role fits the task better than yours.",
  z.object({
    teammate: z.string().describe("Teammate's name"),
    question: z.string().describe("What to ask, with all the context they need"),
  }),
  async (input, ctx) => {
    const me = await prisma.agent.findUnique({
      where: { id: ctx.agentId },
      include: { teammates: true },
    });
    const mate = me?.teammates.find((t) => t.name.toLowerCase() === input.teammate.toLowerCase());
    if (!mate) throw new Error(`${input.teammate} is not one of your teammates`);
    const answer = await askAgentOnce(mate.id, `${ctx.agentName} asks: ${input.question}`);
    return `${mate.name} says:\n${answer}`;
  },
);

const webhookTool = tool(
  "call_webhook",
  "Send JSON to one of your webhook connections and get the response back.",
  z.object({
    connection: z.string().describe("Connection name"),
    payload: z.record(z.string(), z.unknown()).describe("JSON body to send"),
  }),
  async (input, ctx) => {
    const c = await prisma.connection.findFirst({
      where: {
        name: { equals: input.connection, mode: "insensitive" },
        type: "webhook",
        enabled: true,
        agents: { some: { id: ctx.agentId } },
      },
    });
    if (!c) throw new Error(`No enabled webhook "${input.connection}" connected to you`);
    const res = await fetch(c.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(c.token ? { Authorization: `Bearer ${c.token}` } : {}),
      },
      body: JSON.stringify(input.payload),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    return `HTTP ${res.status}\n${text.slice(0, 8000)}`;
  },
);

// ---------- Builder-only tools (change the app from chat) ----------

const builderTools: ToolDef[] = [
  tool(
    "list_agents",
    "List every agent with its role, model, memory count, connections and teammates.",
    z.object({}),
    async () => {
      const agents = await prisma.agent.findMany({
        include: { _count: { select: { memories: true } }, connections: true, teammates: true },
        orderBy: { createdAt: "asc" },
      });
      return agents
        .map(
          (a) =>
            `${a.emoji} ${a.name}${a.isBuilder ? " (builder)" : ""} — ${a.role || "no role"} | ${a.model}/${a.effort} | ${a._count.memories} memories | connections: ${a.connections.map((c) => c.name).join(", ") || "none"} | teammates: ${a.teammates.map((t) => t.name).join(", ") || "none"}`,
        )
        .join("\n");
    },
  ),
  tool(
    "create_agent",
    "Create a new agent.",
    z.object({
      name: z.string(),
      emoji: z.string().optional(),
      role: z.string().describe("One line: what this agent is for"),
      instructions: z.string().describe("Its personality, rules and how it should work"),
      model: z.enum(MODELS.map((m) => m.id) as [string, ...string[]]).optional(),
      effort: z.enum(EFFORTS).optional(),
    }),
    async (input) => {
      const a = await prisma.agent.create({ data: input });
      return `Created agent ${a.emoji} ${a.name} (id ${a.id}).`;
    },
  ),
  tool(
    "update_agent",
    "Change an existing agent's settings. Only send the fields you want to change.",
    z.object({
      agent: z.string().describe("Current name of the agent"),
      name: z.string().optional(),
      emoji: z.string().optional(),
      role: z.string().optional(),
      instructions: z.string().optional(),
      model: z.enum(MODELS.map((m) => m.id) as [string, ...string[]]).optional(),
      effort: z.enum(EFFORTS).optional(),
    }),
    async ({ agent, ...data }) => {
      const a = await findAgent(agent);
      await prisma.agent.update({ where: { id: a.id }, data });
      return `Updated ${a.name}.`;
    },
  ),
  tool(
    "train_agent",
    "Teach another agent by adding a memory to it (or to the shared brain if agent is omitted).",
    z.object({
      agent: z.string().optional().describe("Agent name; leave out for the shared brain"),
      content: z.string(),
      kind,
    }),
    async (input) => {
      const a = input.agent ? await findAgent(input.agent) : null;
      await prisma.memory.create({
        data: { agentId: a?.id ?? null, content: input.content, kind: input.kind, source: "user" },
      });
      return `Taught ${a ? a.name : "the shared brain"}: ${input.content}`;
    },
  ),
  tool(
    "create_connection",
    "Add a connection. type 'mcp' = a remote MCP server URL; 'webhook' = an HTTP endpoint that accepts JSON.",
    z.object({
      name: z.string().describe("Short name, letters/numbers/dashes"),
      type: z.enum(["mcp", "webhook"]),
      url: z.string(),
      token: z.string().optional().describe("Bearer token, if the service needs one"),
      notes: z.string().optional(),
    }),
    async (input) => {
      const c = await prisma.connection.create({ data: { ...input, notes: input.notes ?? "" } });
      return `Created ${c.type} connection "${c.name}".`;
    },
  ),
  tool(
    "connect",
    "Link things together: give an agent a connection, or make two agents teammates (both can ask each other).",
    z.object({
      agent: z.string(),
      connection: z.string().optional().describe("Connection name to give the agent"),
      teammate: z.string().optional().describe("Agent name to pair as teammate"),
    }),
    async (input) => {
      const a = await findAgent(input.agent);
      const done: string[] = [];
      if (input.connection) {
        const c = await findConnection(input.connection);
        await prisma.agent.update({ where: { id: a.id }, data: { connections: { connect: { id: c.id } } } });
        done.push(`${a.name} can now use ${c.name}`);
      }
      if (input.teammate) {
        const t = await findAgent(input.teammate);
        await prisma.agent.update({ where: { id: a.id }, data: { teammates: { connect: { id: t.id } } } });
        await prisma.agent.update({ where: { id: t.id }, data: { teammates: { connect: { id: a.id } } } });
        done.push(`${a.name} and ${t.name} are now teammates`);
      }
      return done.join(". ") || "Nothing to connect — pass connection or teammate.";
    },
  ),
  tool(
    "update_app_settings",
    "Change how the app looks: its name, tagline, or accent color (hex like #22c55e). Changes show up right away.",
    z.object({
      appName: z.string().optional(),
      tagline: z.string().optional(),
      accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    }),
    async (input) => {
      await prisma.appSettings.upsert({ where: { id: "app" }, create: { id: "app", ...input }, update: input });
      return "App settings updated. Tell the user to refresh the page.";
    },
  ),
  tool(
    "list_code_files",
    "List files in this app's source code (from GitHub). Optionally filter by folder.",
    z.object({ folder: z.string().optional() }),
    async (input) => (await github.listFiles(input.folder ?? "")).join("\n"),
  ),
  tool(
    "read_code_file",
    "Read one source file of this app.",
    z.object({ path: z.string() }),
    async (input) => github.readFile(input.path),
  ),
  tool(
    "write_code_file",
    "Create or replace a source file of this app on your work branch (brain/builder). Nothing goes live until the owner merges your pull request. Always read a file before replacing it, and send the whole new file. When the change is complete, call open_pull_request.",
    z.object({
      path: z.string(),
      content: z.string().describe("The complete new file contents"),
      commit_message: z.string(),
    }),
    async (input) => {
      const r = await github.writeFile(input.path, input.content, input.commit_message);
      return `${r.created ? "Created" : "Updated"} ${input.path} on brain/builder. Commit: ${r.commit}`;
    },
  ),
  tool(
    "open_pull_request",
    "Ask the owner to review your code changes: opens a pull request from brain/builder into the live branch. The app only changes after they merge it.",
    z.object({ title: z.string(), description: z.string().describe("What changed, why, and how to check it") }),
    async (input) => `Pull request: ${await github.openPullRequest(input.title, input.description)}. Tell the owner to review and merge it on GitHub.`,
  ),
];


// ---------- Crew tools: the Council and the game's bug list (every agent) ----------

async function latestCouncil() {
  return prisma.council.findFirst({ where: { status: "open" }, orderBy: { createdAt: "desc" } });
}

const crewTools: ToolDef[] = [
  tool(
    "read_skill",
    "Read the full steps of an approved skill (a proven way to do a task). Call it when a task matches one of your skills, then follow it.",
    z.object({ name: z.string().describe("Skill name, e.g. arpg-balance-review") }),
    async (input) => {
      const k = await prisma.skill.findFirst({ where: { name: input.name.trim().toLowerCase(), status: "approved" } });
      if (!k) {
        const all = await prisma.skill.findMany({ where: { status: "approved" }, select: { name: true } });
        return `No approved skill named "${input.name}". Approved skills: ${all.map((x) => x.name).join(", ") || "none yet"}.`;
      }
      return `# ${k.name}\n${k.description}\n\n${k.instructions}`;
    },
  ),
  tool(
    "council_read",
    "Read the open Council session: what your teammates said, found and proposed. Read it before you post.",
    z.object({}),
    async () => {
      const c = await prisma.council.findFirst({ where: { status: "open" }, orderBy: { createdAt: "desc" }, include: { posts: { include: { agent: true }, orderBy: { createdAt: "desc" }, take: 30 } } });
      if (!c) return "No open Council session.";
      const posts = [...c.posts].reverse().map((p) => `- ${p.agent?.name ?? "?"} [${p.kind}]: ${p.text}`);
      return `Council: ${c.topic}\n${posts.join("\n") || "(no posts yet — be the first)"}`;
    },
  ),
  tool(
    "council_post",
    "Say something in the open Council session for the whole crew. kind: say (talk, reply, argue), finding, bug, idea, vote. Keep it to 1-3 sentences and name the teammate you reply to.",
    z.object({
      kind: z.enum(["say", "finding", "bug", "idea", "vote"]),
      text: z.string().describe("What you say (1-3 sentences)"),
    }),
    async (input, ctx) => {
      const c = await latestCouncil();
      if (!c) return "No open Council session.";
      await prisma.councilPost.create({ data: { councilId: c.id, agentId: ctx.agentId, kind: input.kind, text: input.text.slice(0, 1500), link: "" } });
      await prisma.council.update({ where: { id: c.id }, data: { updatedAt: new Date() } });
      return "Posted to the Council.";
    },
  ),
  tool(
    "engine_board",
    "Read the Engine Lab roadmap for Embervale's next-gen WebGPU engine (tasks, owners, status, notes) and the latest speed tests.",
    z.object({}),
    async () => engineBoard(),
  ),
  tool(
    "engine_update",
    "Update an Engine Lab task you work on: status (todo, doing, done, blocked) and/or a progress note. Use the id from engine_board.",
    z.object({ id: z.string(), status: z.enum(["todo", "doing", "done", "blocked"]).optional(), notes: z.string().optional().describe("What you found or did, with file names and numbers") }),
    async (input) => engineTask(input),
  ),
  tool(
    "game_bugs",
    "List the open bug reports and ideas for the Embervale game (GitHub issues). Read-only.",
    z.object({}),
    async () => {
      if (!gameGh.gameGithubConfigured()) return "The game's GitHub isn't connected.";
      const list = await gameGh.listIssues("open");
      return list.filter((i) => !i.pr).map((i) => `#${i.number} ${i.title}`).join("\n") || "No open issues.";
    },
  ),
  tool(
    "game_file",
    "Read a file (or list a folder) of the Embervale game code, e.g. src or src/main.ts. Read-only. Returns 12,000 characters at a time: use start to read further, or find to jump to the first line containing a word.",
    z.object({
      path: z.string(),
      start: z.number().int().min(0).optional().describe("Character to start at (default 0)"),
      find: z.string().optional().describe("Jump to the first place this text appears, e.g. '@media' or 'function spawnMonster'"),
    }),
    async (input) => {
      const all = await gameGh.readGameFile(input.path);
      let from = input.start ?? 0;
      if (input.find) {
        const i = all.indexOf(input.find);
        if (i < 0) return `"${input.find}" isn't in ${input.path}.`;
        from = Math.max(0, all.lastIndexOf("\n", Math.max(0, i - 400)) + 1);
      }
      const part = all.slice(from, from + 12000);
      const end = from + part.length;
      return `${part}${end < all.length ? `\n\n[showing ${from}-${end} of ${all.length} characters; call again with start: ${end} for more]` : ""}`;
    },
  ),
];

// ---------- Assembly ----------

export function toolsFor(opts: { isBuilder: boolean; hasTeammates: boolean; hasWebhooks: boolean }) {
  const list = [...memoryTools, ...crewTools];
  if (opts.hasTeammates) list.push(teammateTool);
  if (opts.hasWebhooks) list.push(webhookTool);
  if (opts.isBuilder) list.push(...builderTools);
  return list;
}

const ALL_TOOLS = new Map(
  [...memoryTools, ...crewTools, teammateTool, webhookTool, ...builderTools].map((t) => [t.name, t]),
);

export function toApiTools(list: ToolDef[], streaming: boolean): Anthropic.Beta.BetaTool[] {
  return list.map((t) => {
    const { $schema, ...schema } = z.toJSONSchema(t.schema) as Record<string, unknown>;
    return {
      name: t.name,
      description: t.description,
      input_schema: schema as Anthropic.Beta.BetaTool.InputSchema,
      ...(streaming ? { eager_input_streaming: true } : {}),
    };
  });
}

/** Validate and run one custom tool call. Never throws. */
export async function runTool(name: string, input: unknown, ctx: ToolContext) {
  const t = ALL_TOOLS.get(name);
  if (!t) return { ok: false, content: `Unknown tool ${name}` };
  const parsed = t.schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, content: `Invalid input for ${name}: ${parsed.error.message}` };
  }
  try {
    return { ok: true, content: (await t.run(parsed.data, ctx)) || "Done." };
  } catch (e) {
    return { ok: false, content: e instanceof Error ? e.message : String(e) };
  }
}
