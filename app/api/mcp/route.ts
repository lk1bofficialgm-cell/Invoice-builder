// MCP server for this app, so Claude Code (or any MCP client) can talk to your
// agents and their memories.
//
//   claude mcp add --transport http brain https://YOUR-APP/api/mcp \
//     --header "Authorization: Bearer $BRAIN_API_KEY"
//
// Stateless Streamable HTTP: every POST carries one JSON-RPC message (or a batch)
// and gets a plain JSON reply.

import { timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import { askAgent } from "@/lib/brain/run";
import { MEMORY_KINDS } from "@/lib/models";

export const runtime = "nodejs";
export const maxDuration = 300;

type RpcRequest = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: any };

const TOOLS = [
  {
    name: "list_agents",
    description: "List the agents in the Brain app with their roles.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ask_agent",
    description:
      "Send a message to one of the Brain app's agents and get its reply. The agent uses its own memories and tools. Pass conversation_id from a previous reply to continue that chat. Ask the agent named 'Builder' to change the app itself.",
    inputSchema: {
      type: "object",
      properties: {
        agent: { type: "string", description: "Agent name" },
        message: { type: "string" },
        conversation_id: { type: "string", description: "Optional: continue an earlier chat" },
      },
      required: ["agent", "message"],
    },
  },
  {
    name: "get_memories",
    description: "Read an agent's memories, or the shared brain if agent is left out.",
    inputSchema: {
      type: "object",
      properties: { agent: { type: "string" } },
    },
  },
  {
    name: "remember",
    description: "Teach an agent something by adding a memory (or to the shared brain if agent is left out).",
    inputSchema: {
      type: "object",
      properties: {
        agent: { type: "string" },
        content: { type: "string" },
        kind: { type: "string", enum: [...MEMORY_KINDS] },
      },
      required: ["content"],
    },
  },
];

function authorized(req: Request) {
  const expected = process.env.BRAIN_API_KEY;
  if (!expected) return false;
  const header = req.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : new URL(req.url).searchParams.get("key") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function agentByName(name: string) {
  const a = await prisma.agent.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
  if (!a) throw new Error(`No agent named "${name}". Use list_agents to see them.`);
  return a;
}

async function callTool(name: string, args: Record<string, any>): Promise<string> {
  switch (name) {
    case "list_agents": {
      const agents = await prisma.agent.findMany({
        include: { _count: { select: { memories: true } } },
        orderBy: { createdAt: "asc" },
      });
      if (!agents.length) return "No agents yet.";
      return agents
        .map((a) => `${a.emoji} ${a.name} — ${a.role || "no role"} (${a._count.memories} memories)`)
        .join("\n");
    }
    case "ask_agent": {
      const a = await agentByName(String(args.agent ?? ""));
      const r = await askAgent(a.id, String(args.message ?? ""), args.conversation_id ?? null);
      return [
        r.text || "(no text reply)",
        r.errors.length ? `\nErrors: ${r.errors.join("; ")}` : "",
        `\n[conversation_id: ${r.conversationId}]`,
      ].join("");
    }
    case "get_memories": {
      const a = args.agent ? await agentByName(String(args.agent)) : null;
      const rows = await prisma.memory.findMany({
        where: { agentId: a?.id ?? null },
        orderBy: { createdAt: "desc" },
        take: 200,
      });
      return rows.length ? rows.map((m) => `- (${m.kind}) ${m.content}`).join("\n") : "No memories.";
    }
    case "remember": {
      const a = args.agent ? await agentByName(String(args.agent)) : null;
      const kind = MEMORY_KINDS.includes(args.kind) ? args.kind : "fact";
      await prisma.memory.create({
        data: { agentId: a?.id ?? null, content: String(args.content ?? ""), kind, source: "user" },
      });
      return `Saved to ${a ? a.name : "the shared brain"}.`;
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

async function handle(msg: RpcRequest) {
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });

  // Notifications (no id) get no reply.
  if (msg.id === undefined || msg.id === null) return null;

  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: msg.params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "brain", version: "1.0.0" },
        instructions:
          "Brain is the owner's agent training camp. Use list_agents first, then ask_agent to delegate work to an agent, or remember to teach one.",
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call":
      try {
        const text = await callTool(msg.params?.name, msg.params?.arguments ?? {});
        return reply({ content: [{ type: "text", text }] });
      } catch (e) {
        return reply({ content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true });
      }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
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
