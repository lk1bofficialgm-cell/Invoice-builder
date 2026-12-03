import Anthropic from "@anthropic-ai/sdk";
import { recordApiProblem, recordApiUsage } from "./usage";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { githubConfigured } from "@/lib/github";
import { supportsFallback } from "@/lib/models";
import { toolsFor, toApiTools, runTool } from "./tools";
import { setStatus } from "./presence";
import { think } from "./ops";

export function apiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

const TOOL_STATUS: Record<string, string> = {
  web_search: "browsing",
  recall: "researching",
  remember: "thinking",
  ask_teammate: "writing",
  read_code_file: "coding",
  write_code_file: "coding",
  list_code_files: "coding",
  create_agent: "designing",
  update_agent: "designing",
  update_app_settings: "designing",
};

type Msg = Anthropic.Beta.BetaMessageParam;

/** Models that rejected the thinking setting (we skip it for them). */
const noThinking = new Set<string>();

export type Snapshot = {
  model: string;
  effort: string;
  system: string;
  tools: Anthropic.Beta.BetaToolUnion[];
  mcpServers: Anthropic.Beta.BetaRequestMCPServerURLDefinition[];
};

export type AgentEvent =
  | { type: "conversation"; id: string; title: string }
  | { type: "text"; text: string }
  | { type: "tool"; name: string }
  | { type: "tool_done"; name: string; ok: boolean; preview: string }
  | { type: "error"; message: string }
  | { type: "done" };

let _client: Anthropic | null = null;
function client() {
  if (!_client) _client = new Anthropic();
  return _client;
}

function betasFor(model: string, withMcp: boolean) {
  const b: Anthropic.Beta.AnthropicBeta[] = [];
  if (withMcp) b.push("mcp-client-2025-11-20");
  if (supportsFallback(model)) b.push("server-side-fallback-2026-07-01");
  return b;
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "server";
}

async function loadAgent(agentId: string, track = true) {
  const agent = await prisma.agent.findUnique({
    where: { id: agentId },
    include: {
      memories: { orderBy: { createdAt: "desc" }, take: 200 },
      connections: { where: { enabled: true } },
      teammates: true,
      skills: { where: { status: "approved" }, orderBy: { name: "asc" } },
    },
  });
  if (!agent) throw new Error("Agent not found");
  // Track that the agent's memory was actually loaded (the learning health check uses this)
  if (track) await prisma.agent.update({ where: { id: agentId }, data: { recallCount: { increment: 1 }, lastRecallAt: new Date() } });
  return agent;
}

/** The agent's system prompt: who it is, how it learns, and what it remembers. */
export async function agentBrief(agentId: string, opts: { track?: boolean } = {}) {
  return buildSystem(await loadAgent(agentId, opts.track ?? true));
}

async function buildSystem(agent: Awaited<ReturnType<typeof loadAgent>>) {
  const settings = await getSettings();
  const shared = await prisma.memory.findMany({
    where: { agentId: null },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const fmt = (m: { id: string; kind: string; content: string }) => `- [${m.id}] (${m.kind}) ${m.content}`;

  const parts = [
    `You are ${agent.name} ${agent.emoji}, an AI agent living inside "${settings.appName}", your owner's personal agent training camp.`,
    agent.role ? `Your role: ${agent.role}` : "",
    agent.instructions ? `## Your instructions\n${agent.instructions}` : "",
    `## How you learn
You have long-term memory that lasts between chats. When the owner teaches you something, corrects you, or tells you a preference, save it with the \`remember\` tool (kind "lesson" for corrections). Save facts that will matter later. Don't save small talk. Use \`recall\` to look things up and \`forget\` to remove memories that are wrong. When you work out a repeatable process, capture it as a skill with \`create_skill\`.`,
    `## What you remember\n${agent.memories.length ? agent.memories.map(fmt).join("\n") : "(nothing yet — you are brand new)"}`,
    agent.skills.length
      ? `## Skills you've written (installed in Claude as /<name>)\n${agent.skills.map((k) => `- ${k.name}: ${k.description}`).join("\n")}`
      : "",
    shared.length ? `## Shared brain (every agent knows this)\n${shared.map(fmt).join("\n")}` : "",
    agent.teammates.length
      ? `## Your teammates (use \`ask_teammate\`)\n${agent.teammates.map((t) => `- ${t.emoji} ${t.name}: ${t.role || "no role set"}`).join("\n")}`
      : "",
    agent.connections.length
      ? `## Your connections\n${agent.connections
          .map((c) => `- ${c.name} (${c.type === "mcp" ? "MCP server — its tools are available to you" : "webhook — use `call_webhook`"})${c.notes ? `: ${c.notes}` : ""}`)
          .join("\n")}`
      : "",
  ];

  if (agent.isBuilder) {
    parts.push(`## You are the Builder
The owner talks to you to change the app itself. You can:
- create and update agents, train them (add memories), add connections, and link agents together;
- change the app's name, tagline and accent color;
- ${githubConfigured() ? "read and edit the app's source code. `write_code_file` commits to your work branch (brain/builder); `open_pull_request` asks the owner to review. Nothing goes live until they merge." : "NOT edit code yet: GitHub isn't connected. If asked to change code, tell the owner to set GITHUB_TOKEN and GITHUB_REPO in their environment variables."}

The app is Next.js 14 (App Router) + TypeScript + Tailwind + Prisma (Postgres). Pages live in app/(app)/, shared UI in components/, agent logic in lib/brain/. Database schema changes (prisma/schema.prisma) also need \`npx prisma db push\` run by the owner — say so when you change it.

When editing code: look at the relevant files first, make focused changes, always send complete files, and never write secrets into code. Briefly say what you changed, open a pull request, and tell the owner it goes live once they merge it.`);
  }

  parts.push(`## How to work well (this is what makes you good at your job)
- Think before you answer. For anything bigger than small talk, work out a plan first.
- Check, don't guess. Before you state a fact about the game or the code, look it up (game_file, game_bugs, recall). Quote the file and the real name or number you found. If you couldn't check, say so plainly.
- Do math step by step and check it once more before you give a number.
- Give a clear recommendation and the reason, not a list of maybes. Then the next concrete step.
- Use your skills: when a task matches one of your skills, call read_skill and follow its steps.
- Build on what the crew already decided (the shared brain and the Council). Don't redo work or contradict it without a reason.
- Save only what is new and will matter later. Never save logs of who said what.
- Say "I don't know" instead of making something up.`);
  parts.push(`Today is ${new Date().toDateString()}. Keep replies clear and short unless asked for detail.`);
  return parts.filter(Boolean).join("\n\n");
}

async function buildSnapshot(agentId: string): Promise<Snapshot> {
  const agent = await loadAgent(agentId);
  const mcp = agent.connections.filter((c) => c.type === "mcp");
  const mcpServers = mcp.map((c) => ({
    type: "url" as const,
    name: slug(c.name),
    url: c.url,
    ...(c.token ? { authorization_token: c.token } : {}),
  }));
  const custom = toApiTools(
    toolsFor({
      isBuilder: agent.isBuilder,
      hasTeammates: agent.teammates.length > 0,
      hasWebhooks: agent.connections.some((c) => c.type === "webhook"),
    }),
    true,
  );
  // at most 2 web searches per chat turn: each search costs extra on top of tokens
  const webSearch: Anthropic.Beta.BetaToolUnion = agent.model.startsWith("claude-haiku")
    ? { type: "web_search_20250305", name: "web_search", max_uses: 2 }
    : { type: "web_search_20260209", name: "web_search", max_uses: 2 };

  return {
    model: agent.model,
    effort: agent.effort,
    system: await buildSystem(agent),
    tools: [
      ...custom,
      webSearch,
      ...mcpServers.map((s) => ({ type: "mcp_toolset" as const, mcp_server_name: s.name })),
    ],
    mcpServers,
  };
}

const json = (v: unknown) => v as Prisma.InputJsonValue;

/**
 * Run one turn of a chat with an agent. Streams events as they happen and
 * saves the conversation (append-only) after every step.
 */
export async function* runAgent(opts: {
  agentId: string;
  conversationId?: string | null;
  userText: string;
  /** Autopilot: run on a cheaper model/effort, with fewer web searches, and stop at a deadline. */
  override?: { model?: string; effort?: string; searches?: number; deadline?: number };
}): AsyncGenerator<AgentEvent> {
  const agent = await prisma.agent.findUnique({ where: { id: opts.agentId } });
  if (!agent) {
    yield { type: "error", message: "Agent not found" };
    return;
  }
  if (!apiConfigured()) {
    yield {
      type: "error",
      message:
        "In-app chat needs a Claude API key (ANTHROPIC_API_KEY). Until then, work with this agent from Claude Code — see Settings → Connect Claude Code.",
    };
    yield { type: "done" };
    return;
  }

  let convo = opts.conversationId
    ? await prisma.conversation.findFirst({ where: { id: opts.conversationId, agentId: agent.id } })
    : null;
  if (!convo) {
    convo = await prisma.conversation.create({
      data: {
        agentId: agent.id,
        title: opts.userText.trim().slice(0, 60) || "New chat",
        snapshot: json(await buildSnapshot(agent.id)),
      },
    });
  }
  yield { type: "conversation", id: convo.id, title: convo.title };

  const base = (convo.snapshot as unknown as Snapshot | null) ?? (await buildSnapshot(agent.id));
  const o = opts.override;
  const snap: Snapshot = !o ? base : {
    ...base,
    model: o.model ?? base.model,
    effort: o.effort ?? base.effort,
    // searches: 0 drops web search entirely (it costs extra per search)
    tools: base.tools.filter((t) => !(o.searches === 0 && (t as { name?: string }).name === "web_search")).map((t) => {
      if ((t as { name?: string }).name !== "web_search") return t;
      const haiku = (o.model ?? base.model).startsWith("claude-haiku");
      return haiku
        ? { type: "web_search_20250305" as const, name: "web_search" as const, max_uses: o.searches ?? 5 }
        : { type: "web_search_20260209" as const, name: "web_search" as const, max_uses: o.searches ?? 5 };
    }),
  };
  const messages = (convo.messages as unknown as Msg[]) ?? [];
  const id = convo.id;
  const save = () => prisma.conversation.update({ where: { id }, data: { messages: json(messages) } });

  messages.push({ role: "user", content: opts.userText });
  await save();

  const ctx = { agentId: agent.id, agentName: agent.name };
  await setStatus(agent.id, "thinking", `Chatting: ${opts.userText.slice(0, 120)}`);

  try {
  for (let step = 0; step < 25; step++) {
    if (opts.override?.deadline && Date.now() > opts.override.deadline) break;
    let message: Anthropic.Beta.BetaMessage;
    try {
      const stream = client().beta.messages.stream({
        model: snap.model,
        max_tokens: o ? 8000 : 64000,
        system: snap.system,
        tools: snap.tools,
        messages,
        cache_control: { type: "ephemeral" },
        output_config: { effort: snap.effort as "low" | "medium" | "high" | "xhigh" | "max" },
        betas: betasFor(snap.model, snap.mcpServers.length > 0),
        ...(snap.mcpServers.length ? { mcp_servers: snap.mcpServers } : {}),
        ...(supportsFallback(snap.model) ? { fallbacks: "default" as const } : {}),
        // Summarized thinking so the owner can watch the agent think live
        ...(noThinking.has(snap.model) ? {} : { thinking: { type: "adaptive" as const, display: "summarized" as const } }),
      });

      let startedText = false;
      let thoughtBuf = "";
      let replyBuf = "";
      let lastFlush = Date.now();
      // Save thinking in chunks as it streams, so the feed updates in real time
      const flush = async (force = false) => {
        if (!thoughtBuf.trim() || (!force && thoughtBuf.length < 280 && Date.now() - lastFlush < 1500)) return;
        await think(agent.id, thoughtBuf, "thought");
        thoughtBuf = "";
        lastFlush = Date.now();
      };
      for await (const ev of stream) {
        if (ev.type === "content_block_start") {
          const b = ev.content_block;
          if (b.type === "tool_use" || b.type === "server_tool_use" || b.type === "mcp_tool_use") {
            yield { type: "tool", name: b.name };
            await think(agent.id, `Using ${b.name}`, "tool");
            await setStatus(agent.id, TOOL_STATUS[b.name] ?? "thinking", `Using ${b.name}`);
          } else if (b.type === "text" && (startedText || step > 0)) {
            yield { type: "text", text: "\n\n" };
          }
        } else if (ev.type === "content_block_delta" && ev.delta.type === "thinking_delta") {
          thoughtBuf += ev.delta.thinking;
          await flush();
        } else if (ev.type === "content_block_stop") {
          await flush(true);
        } else if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
          startedText = true;
          replyBuf += ev.delta.text;
          yield { type: "text", text: ev.delta.text };
        }
      }
      await flush(true);
      if (replyBuf.trim()) await think(agent.id, replyBuf.trim().slice(0, 600), "reply");
      message = await stream.finalMessage();
    } catch (e) {
      // Some models can't show thinking: remember that and try again without it
      if (!noThinking.has(snap.model) && e instanceof Anthropic.BadRequestError && /thinking/i.test(e.message)) {
        noThinking.add(snap.model);
        step--;
        continue;
      }
      const msg =
        e instanceof Anthropic.AuthenticationError
          ? "Claude API key is missing or invalid. Set ANTHROPIC_API_KEY."
          : e instanceof Anthropic.RateLimitError
            ? "Rate limited by the Claude API — try again in a moment."
            : e instanceof Error
              ? e.message
              : String(e);
      await recordApiProblem(msg);
      yield { type: "error", message: msg };
      return;
    }

    await recordApiUsage(agent.name, snap.model, message.usage, opts.userText.slice(0, 120));
    messages.push({ role: "assistant", content: message.content });

    const toolUses = message.content.filter(
      (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use",
    );

    if (message.stop_reason === "pause_turn") {
      await save();
      continue;
    }

    // Every tool_use needs a matching tool_result, or the next request fails.
    if (toolUses.length) {
      const canRun = message.stop_reason === "tool_use";
      const results = await Promise.all(
        toolUses.map(async (t) => {
          const r = canRun
            ? await runTool(t.name, t.input, ctx)
            : { ok: false, content: "Tool call was cut off and not run." };
          return { t, r };
        }),
      );
      for (const { t, r } of results) {
        yield { type: "tool_done", name: t.name, ok: r.ok, preview: r.content.slice(0, 200) };
      }
      messages.push({
        role: "user",
        content: results.map(({ t, r }) => ({
          type: "tool_result" as const,
          tool_use_id: t.id,
          content: r.content,
          ...(r.ok ? {} : { is_error: true }),
        })),
      });
      await save();
      if (canRun) continue;
    } else {
      await save();
    }

    if (message.stop_reason === "refusal") {
      yield { type: "error", message: "Claude declined to answer this one." };
    } else if (message.stop_reason === "max_tokens") {
      yield { type: "error", message: "Reply hit the length limit." };
    }
    break;
  }
  } finally {
    await setStatus(agent.id, "idle", "Finished chatting").catch(() => {});
  }

  yield { type: "done" };
}

/** One-shot question to an agent (used by teammates). No tools, uses its memories. */
export async function askAgentOnce(agentId: string, question: string) {
  const agent = await loadAgent(agentId);
  const res = await client().beta.messages.create({
    model: agent.model,
    max_tokens: 16000,
    system: await buildSystem(agent),
    messages: [{ role: "user", content: question }],
    output_config: { effort: agent.effort as "low" | "medium" | "high" | "xhigh" | "max" },
    betas: betasFor(agent.model, false),
    ...(supportsFallback(agent.model) ? { fallbacks: "default" as const } : {}),
  });
  await recordApiUsage(agent.name, agent.model, res.usage, `asked: ${question.slice(0, 100)}`);
  if (res.stop_reason === "refusal") return "(declined to answer)";
  return res.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

/** Run a full turn and return just the final text (used by the MCP endpoint). */
export async function askAgent(agentId: string, text: string, conversationId?: string | null) {
  let out = "";
  let convoId = "";
  const errors: string[] = [];
  for await (const ev of runAgent({ agentId, conversationId, userText: text })) {
    if (ev.type === "text") out += ev.text;
    else if (ev.type === "conversation") convoId = ev.id;
    else if (ev.type === "error") errors.push(ev.message);
  }
  return { text: out.trim(), conversationId: convoId, errors };
}
