// MCP server for this app. Claude Code connects here and becomes the engine:
// it plays your agents, reports what they're doing, saves files, and hands in
// work for your approval.
//
//   claude mcp add --transport http brain https://YOUR-APP/api/mcp \
//     --header "Authorization: Bearer $BRAIN_API_KEY"
//
// Stateless Streamable HTTP: each POST is one JSON-RPC message (or a batch)
// and gets a plain JSON reply.

import { fresh, logUsage, modelLabel, vaultReport, type UsageIn } from "@/lib/brain/usage";
import { timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { askAgent, agentBrief, apiConfigured, runAgent } from "@/lib/brain/run";
import { setStatus } from "@/lib/brain/presence";
import { submitReview } from "@/lib/brain/reviews";
import { getLearning, repairLearning } from "@/lib/brain/learning";
import { botAccount, onlineOverview } from "@/lib/game";
import * as ghg from "@/lib/github-game";
import { waitUntil } from "@vercel/functions";
import { startAutopilot, runAutopilot, autopilotView } from "@/lib/brain/autopilot";
import { snapshotAgent, snapshotAll, restoreSnapshot } from "@/lib/brain/backup";
import { engineBoard, engineTask, engineBench } from "@/lib/brain/engine";
import { think, logMoney, toCents, money, bankFor, businessByName, businessStats, stationReport, treasury } from "@/lib/brain/ops";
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

const OPS_TOOLS = [
  // --- GitHub (the game repo) ---
  { name: "github_status", description: "The game's GitHub repo: is the live site (GitHub Pages) on, last site build, recent commits, open issues and PRs.", inputSchema: obj({ enable_pages: { type: "boolean", description: "Turn GitHub Pages on from the gh-pages branch if it's off" } }) },
  { name: "github_issue", description: "File a bug, defect or idea as a GitHub issue on the game repo. Be specific: what you did, what happened, what should happen.", inputSchema: obj({ agent: s("Agent filing it"), title: s("Short title"), body: s("Details in Markdown: steps, expected, actual, where"), labels: s("Comma-separated, e.g. bug,balance,ui,idea,secret") }, ["agent", "title", "body"]) },
  { name: "agent_backup", description: "Save a full copy (settings + memories) of one agent, or of every agent if agent is left out.", inputSchema: obj({ agent: s("Agent name (optional)") }) },
  { name: "agent_backups", description: "List saved copies of an agent (or of agents that were deleted, with deleted=true).", inputSchema: obj({ agent: s("Agent name"), deleted: { type: "boolean" } }) },
  { name: "agent_restore", description: "Put an agent back the way it was in a saved copy (a copy of now is saved first). Also brings back a deleted agent.", inputSchema: obj({ snapshot_id: s("Copy id from agent_backups") }, ["snapshot_id"]) },
  { name: "engine_board", description: "Read the Engine Lab roadmap (Embervale's next-gen WebGPU engine) and the latest speed tests.", inputSchema: obj({}) },
  { name: "engine_task", description: "Add a roadmap task (no id) or update one (with id): status todo|doing|done|blocked, owner, notes.", inputSchema: obj({ id: s("Task id to update"), title: s("Title"), detail: s("What it means"), owner: s("Agent"), status: s("Status", { enum: ["todo", "doing", "done", "blocked"] }), notes: s("Progress notes"), order: { type: "number" } }) },
  { name: "engine_bench", description: "Record a speed test of the game renderer.", inputSchema: obj({ renderer: s("webgl or webgpu"), device: s("desktop, phone or headless"), fps: { type: "number" }, draw_calls: { type: "number" }, triangles: { type: "number" }, note: s("Note"), by: s("Who ran it") }, ["renderer", "fps"]) },
  { name: "crew_autopilot", description: "Start the crew working and learning on their own for a few minutes (start=true), or see how the session is going. Costs a little Claude API credit (Haiku).", inputSchema: obj({ start: { type: "boolean" }, minutes: { type: "number", description: "1-4, default 3" } }) },
  { name: "github_patrol", description: "Set up or start the crew's daily patrol on GitHub Actions (bots play-test the game, report to the Council, file new bugs). setup=true stores Brain's key as a repo secret; run=true starts a patrol now.", inputSchema: obj({ setup: { type: "boolean" }, run: { type: "boolean" } }) },
  { name: "game_cleanup", description: "Delete test data from Embervale online: a (non-bot) player account by name and/or a party by code.", inputSchema: obj({ player: s("Player name to delete"), party: s("Party code to delete") }) },
  { name: "github_issues", description: "List issues and PRs on the game repo.", inputSchema: obj({ state: s("open, closed or all", { enum: ["open", "closed", "all"] }) }) },
  { name: "github_comment", description: "Comment on a game repo issue or PR.", inputSchema: obj({ agent: s("Agent"), number: { type: "number", description: "Issue or PR number" }, body: s("Comment") }, ["agent", "number", "body"]) },
  { name: "github_read", description: "Read a file (or list a folder) in the game repo.", inputSchema: obj({ path: s("Path, e.g. src/main.ts or src"), ref: s("Branch (default: main game branch)") }, ["path"]) },
  { name: "github_branch", description: "Make a work branch crew/<name> off the main game branch, for a fix.", inputSchema: obj({ name: s("Short name, e.g. fix-door-key") }, ["name"]) },
  { name: "github_write", description: "Write a file on a crew/... branch (never the main branch).", inputSchema: obj({ branch: s("crew/... branch"), path: s("File path"), content: s("Full new file content"), message: s("Commit message") }, ["branch", "path", "content", "message"]) },
  { name: "github_pr", description: "Open a pull request from a crew/... branch into the main game branch. The owner reviews and merges.", inputSchema: obj({ agent: s("Agent"), branch: s("crew/... branch"), title: s("Title"), body: s("What it fixes and how it was tested") }, ["agent", "branch", "title", "body"]) },
  // --- Token Vault (Kura) ---
  { name: "log_usage", description: "Add AI spend to the Token Vault: Claude Code work (tokens per job) or Higgsfield credits. rows: [{source: 'claude-code'|'higgsfield', who, model, inputTokens, outputTokens, cacheRead, cacheWrite, calls, credits, note, at, key}]. Give each row a key so importing twice never counts twice.", inputSchema: obj({ rows: { type: "array", items: { type: "object" } } }, ["rows"]) },
  { name: "usage_report", description: "Read the Token Vault: spend in the last 24 hours and 7 days by source, the biggest spenders, Higgsfield credits left and the station API status.", inputSchema: obj({ days: { type: "number" } }) },
  { name: "set_budget", description: "Set Token Vault numbers: daily fresh-token budget (0 = none) and/or the Higgsfield credits left right now.", inputSchema: obj({ tokenBudgetDaily: { type: "number" }, hfCredits: { type: "number" } }) },

  { name: "merge_agent", description: "Fold one crew member into another: back them up, move their memories, skills, reviews and Council posts to the one taking over, add a line to that one's role, then remove them. If the removed one is the Station Chief, the one taking over becomes Station Chief. Only do this with the owner's OK.", inputSchema: obj({ from: s("Agent to remove"), into: s("Agent taking over"), duty: s("One line added to the taker's role, e.g. 'Also owns sound.'") }, ["from", "into"]) },

  // --- The Council ---
  { name: "council_open", description: "Open a council session on a topic (e.g. 'Embervale playtest review').", inputSchema: obj({ topic: s("Topic") }, ["topic"]) },
  { name: "council_say", description: "Speak in a council session. kind: say (talk/argue), finding, bug, idea, vote (your vote on a proposal), decision (chief only).", inputSchema: obj({ council_id: s("Council id (default: latest open)"), agent: s("Agent speaking"), kind: s("Kind", { enum: ["say", "finding", "bug", "idea", "vote", "decision"] }), text: s("What they say"), link: s("Optional link, e.g. a GitHub issue") }, ["agent", "text"]) },
  { name: "council_read", description: "Read a council session (default: latest).", inputSchema: obj({ council_id: s("Council id") }) },
  { name: "council_close", description: "Close a council session with a summary of what was decided.", inputSchema: obj({ council_id: s("Council id"), summary: s("What the council decided") }, ["summary"]) },
  { name: "game_account", description: "Make (or sign back in to) this agent's own Embervale online account. Returns a play token for the game client. Bot accounts have no password; they can only be used through this tool.", inputSchema: obj({ agent: s("Agent name") }, ["agent"]) },
  { name: "game_online", description: "Embervale online: how many accounts exist, who is online right now and where, and recent parties with their boss progress.", inputSchema: obj({}) },
  { name: "think", description: "Post a thought to the agent's live thinking feed (the owner watches it in real time). Use it often: what you're considering, your plan, why you chose something.", inputSchema: obj({ agent: s("Agent name"), text: s("The thought, in plain words"), kind: s("Kind", { enum: ["thought", "plan", "decision"] }) }, ["agent", "text"]) },
  { name: "station_report", description: "One-screen overview for the Station Chief: who is idle, reviews waiting, messages to answer, posts due, business verdicts, money. Use it to decide who should work on what next.", inputSchema: obj({}) },
  { name: "list_businesses", description: "Businesses the crew runs (each is a Factory room), with 30-day income/costs, crew and the War Room verdict.", inputSchema: obj({}) },
  { name: "add_business", description: "Start tracking a new business (e.g. an online shop or a freelance service).", inputSchema: obj({ name: s("Name"), kind: s("e.g. 'Etsy shop', 'Fiverr service', 'Game assets'"), description: s("What it sells and to whom"), url: s("Link, if any"), crew: s("Comma-separated agent names who work on it; they share its money") }, ["name"]) },
  { name: "update_business", description: "Change a business: status (active/paused/stopped), crew, description or link.", inputSchema: obj({ name: s("Business name"), status: s("Status", { enum: ["active", "paused", "stopped"] }), crew: s("Comma-separated agent names (replaces the crew)"), description: s("Description"), url: s("Link") }, ["name"]) },
  { name: "log_money", description: "Record real money in or out. Positive = income, negative = cost. Income/costs of a business are split into the bank accounts of its crew; with agent set, it all goes to that agent. Only log real numbers, never estimates.", inputSchema: obj({ amount: s("Dollars, e.g. '24.99' or '-12'"), business: s("Business name (optional)"), agent: s("Agent to credit directly (optional)"), category: s("e.g. sales, ads, fees, subscription"), note: s("What it was"), monthly: { type: "boolean", description: "A cost that repeats every month (subscriptions)" }, date: s("ISO date if not today") }, ["amount"]) },
  { name: "bank_statement", description: "An agent's bank balance and recent statement.", inputSchema: obj({ agent: s("Agent name") }, ["agent"]) },
  { name: "add_message", description: "Put a message that needs an answer into the Comms Lab inbox (e.g. an email or shop message you read with a connector).", inputSchema: obj({ channel: s("Where it came from", { enum: ["email", "etsy", "tiktok", "fiverr", "other"] }), sender: s("Who sent it"), subject: s("Subject"), body: s("The message"), business: s("Business it's about (optional)") }, ["body"]) },
  { name: "list_messages", description: "Messages in the Comms Lab inbox.", inputSchema: obj({ status: s("Filter", { enum: ["new", "drafted", "done", "ignored"] }) }) },
  { name: "draft_reply", description: "Write a reply draft for an inbox message. The owner reads it and sends it; you never send it yourself.", inputSchema: obj({ message_id: s("Message id"), agent: s("Agent writing it"), draft: s("The reply") }, ["message_id", "agent", "draft"]) },
  { name: "schedule_post", description: "Add content to the Publishing Bay schedule (a TikTok, product listing, video, blog post...). The owner posts it; mark_posted when done.", inputSchema: obj({ title: s("Title"), channel: s("Where", { enum: ["tiktok", "etsy", "youtube", "instagram", "blog", "other"] }), caption: s("Caption or text"), when: s("ISO date-time to post (optional)"), file: s("Path of a file in the 'Publishing' project (optional)"), business: s("Business (optional)"), agent: s("Agent who made it") }, ["title"]) },
  { name: "list_posts", description: "The publishing schedule.", inputSchema: obj({}) },
  { name: "mark_posted", description: "Mark a scheduled post as posted.", inputSchema: obj({ post_id: s("Post id") }, ["post_id"]) },
  { name: "war_room", description: "What's working and what isn't: each business's verdict (keep / watch / pivot / new) from real money, plus open plans.", inputSchema: obj({}) },
  { name: "add_plan", description: "Put a call on the War Room board: keep, watch, pivot (stop and switch), or start (a new idea). Explain why with numbers.", inputSchema: obj({ verdict: s("Call", { enum: ["keep", "watch", "pivot", "start"] }), title: s("Short title"), note: s("Why, with numbers"), business: s("Business (optional)"), agent: s("Agent making the call") }, ["verdict", "title"]) },
  { name: "search_archives", description: "Search everything ever saved: memories, thoughts, activity, reviews, plans, messages.", inputSchema: obj({ query: s("Words to look for") }, ["query"]) },
];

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
    inputSchema: obj({ agent: s("Agent name"), message: s("The task"), conversation_id: s("Continue an earlier chat"), background: { type: "boolean", description: "Run in the background (for long jobs on Opus). Returns right away; read the answer later with agent_reply." } }, ["agent", "message"]),
  },
  {
    name: "agent_reply",
    description: "Read an agent's latest chat answer (use after run_agent_on_api with background). Says if they're still working.",
    inputSchema: obj({ agent: s("Agent name"), conversation_id: s("Which chat (default: their newest)") }, ["agent"]),
  },
];

const INSTRUCTIONS = `This is the owner's Brain: a sci-fi command base of AI agents they are training. You (Claude Code) are the engine that powers the agents.

How to work as an agent:
1. become_agent to load who they are and what they remember. Then act as that agent.
2. set_status every time the agent moves to a new kind of step. Be specific in detail. The owner is watching the station live: status moves the agent to a room (Research Lab, Factory, Workshop, Comms Lab, Publishing Bay, War Room, Treasury, Archives, Review Bay, Quarters).
2b. Use think often to post what the agent is considering and deciding. The owner reads the thinking feed in real time.
3. Save the agent's work with save_file into a project folder.
4. When something is ready for the owner, submit_for_review, then check_review. If it's sent back, the feedback is already saved as a lesson; redo the work and resubmit.
5. Use remember when the owner teaches or corrects something.
6. When an agent works out a repeatable way to do something (or the owner teaches a process), capture it with create_skill. After the owner approves it, run install_skills and write the files so the skill is live in Claude Code. Tell the owner they can download it from the app's Skills page to add it to claude.ai.
7. When done, set_status to idle.

The station runs businesses. station_report gives the overview (the Builder is the Station Chief: keep idle agents busy). Research Lab: find what sells and why, then make an original version (never copy someone's design, photos or text). Factory: make products. Treasury: log_money with real numbers only; business money is split into the crew's bank accounts. Comms Lab: add_message + draft_reply (never send for the owner). Publishing Bay: schedule_post. War Room: war_room + add_plan. Archives: search_archives.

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
    case "github_status": {
      const on = a.enable_pages === true ? await ghg.enablePages() : "";
      const st = await ghg.gameStatus();
      return [on, `Repo ${st.repo} (game branch ${st.base}, default ${st.defaultBranch})`, `Live site: ${st.pages}`, `Last site build: ${st.lastPagesBuild}`, `Open issues: ${st.openIssues} · open PRs: ${st.openPRs}`, "Recent commits:", ...st.recentCommits.map((c) => `- ${c}`)].filter(Boolean).join("\n");
    }
    case "github_issue": {
      const ag = await agentByName(a.agent);
      const r = await ghg.createIssue(`${ag.emoji} ${ag.name}`, String(a.title), String(a.body), a.labels ? String(a.labels).split(",").map((x) => x.trim()).filter(Boolean) : []);
      await think(ag.id, `Filed issue #${r.number}: ${a.title}`, "decision");
      return `Filed #${r.number}: ${r.url}`;
    }
    case "github_patrol": {
      const out: string[] = [];
      if (a.setup === true) out.push(await ghg.setPatrolSecret());
      if (a.run === true) out.push(await ghg.runWorkflow("bots.yml"));
      return out.join("\n") || "Nothing to do: pass setup and/or run.";
    }
    case "game_cleanup": {
      const out: string[] = [];
      if (a.party) {
        const p = await prisma.gameParty.findUnique({ where: { code: String(a.party).toUpperCase() } });
        if (p) { await prisma.gamePlayer.updateMany({ where: { partyId: p.id }, data: { partyId: null } }); await prisma.gameParty.delete({ where: { id: p.id } }); out.push(`Deleted party ${p.code}.`); } else out.push("No such party.");
      }
      if (a.player) {
        const r = await prisma.gamePlayer.deleteMany({ where: { nameKey: String(a.player).toLowerCase(), isBot: false } });
        out.push(r.count ? `Deleted player ${a.player}.` : "No such (non-bot) player.");
      }
      return out.join("\n") || "Nothing to delete.";
    }
    case "github_issues": {
      const rows = await ghg.listIssues(pickEnum(a.state, ["open", "closed", "all"] as const) ?? "open");
      return rows.map((i) => `${i.pr ? "PR" : "#"}${i.number} [${i.state}] ${i.title}${i.labels.length ? ` (${i.labels.join(", ")})` : ""}`).join("\n") || "Nothing.";
    }
    case "github_comment": {
      const ag = await agentByName(a.agent);
      return `Commented: ${await ghg.commentIssue(`${ag.emoji} ${ag.name}`, Number(a.number), String(a.body))}`;
    }
    case "github_read": return ghg.readGameFile(String(a.path), a.ref ? String(a.ref) : undefined);
    case "github_branch": return `Branch ready: ${await ghg.createBranch(String(a.name))}`;
    case "github_write": return `Committed: ${await ghg.writeGameFile(String(a.branch), String(a.path), String(a.content), String(a.message))}`;
    case "github_pr": {
      const ag = await agentByName(a.agent);
      const url = await ghg.openPR(`${ag.emoji} ${ag.name}`, String(a.branch), String(a.title), String(a.body));
      await think(ag.id, `Opened a pull request: ${a.title}`, "decision");
      return `PR opened: ${url}`;
    }
    case "log_usage": {
      const rows = Array.isArray(a.rows) ? (a.rows as UsageIn[]) : [];
      const r = await logUsage(rows);
      return `Token Vault: ${r.added} added, ${r.skipped} already there.`;
    }
    case "usage_report": {
      const v = await vaultReport(Math.min(60, Math.max(1, Number(a.days ?? 7))));
      const f = (n: number) => n.toLocaleString("en-US");
      const lines = [
        `Last 24h: ${f(fresh(v.last24))} fresh tokens (${f(v.last24.cacheRead)} cache reads), about $${v.last24.usd.toFixed(2)} at API prices, ${v.last24.credits.toFixed(2)} Higgsfield credits.`,
        `Last 7 days: ${f(fresh(v.last7))} fresh tokens, about $${v.last7.usd.toFixed(2)}, ${v.last7.credits.toFixed(2)} Higgsfield credits.`,
        `Station API: ${v.settings?.apiStatus || "working"}. Higgsfield credits left: ${v.settings?.hfCredits ?? "unknown"}.`,
        "Top spenders:",
        ...v.who.slice(0, 8).map((w) => `- ${w.name || "?"}: ${f(fresh(w))} fresh, $${w.usd.toFixed(2)} (${w.models.map(modelLabel).join(", ")})`),
      ];
      return lines.join("\n");
    }
    case "set_budget": {
      const data: { tokenBudgetDaily?: number; hfCredits?: number; hfCheckedAt?: Date } = {};
      if (a.tokenBudgetDaily != null) data.tokenBudgetDaily = Math.max(0, Math.round(Number(a.tokenBudgetDaily)));
      if (a.hfCredits != null) { data.hfCredits = Number(a.hfCredits); data.hfCheckedAt = new Date(); }
      await prisma.appSettings.upsert({ where: { id: "app" }, update: data, create: { id: "app", ...data } });
      return "Token Vault updated.";
    }
    case "merge_agent": {
      const from = await agentByName(a.from);
      const into = await agentByName(a.into);
      if (from.id === into.id) return "Pick two different agents.";
      await snapshotAgent(from.id, `before merging into ${into.name}`);
      await snapshotAgent(into.id, `before taking over ${from.name}`);
      const tag = (c: string) => (c.startsWith(`[from ${from.name}] `) ? c : `[from ${from.name}] ${c}`);
      const mems = await prisma.memory.findMany({ where: { agentId: from.id } });
      for (const m of mems) await prisma.memory.update({ where: { id: m.id }, data: { agentId: into.id, content: tag(m.content) } });
      const skills = await prisma.skill.updateMany({ where: { agentId: from.id }, data: { agentId: into.id } });
      const reviews = await prisma.review.updateMany({ where: { agentId: from.id }, data: { agentId: into.id } });
      await prisma.councilPost.updateMany({ where: { agentId: from.id }, data: { agentId: into.id } });
      await prisma.engineTask.updateMany({ where: { owner: from.name }, data: { owner: into.name } });
      const fresh = await prisma.agent.findUniqueOrThrow({ where: { id: into.id } });
      const duty = String(a.duty ?? "").trim();
      await prisma.agent.update({
        where: { id: into.id },
        data: { ...(duty && !fresh.role.includes(duty) ? { role: `${fresh.role} ${duty}`.trim().slice(0, 300) } : {}), ...(from.isBuilder ? { isBuilder: true } : {}) },
      });
      await prisma.agent.delete({ where: { id: from.id } });
      await prisma.memory.create({ data: { agentId: into.id, kind: "fact", source: "user", content: `On ${new Date().toISOString().slice(0, 10)} ${from.name} (${from.role.slice(0, 120)}) was merged into you. Their memories are marked [from ${from.name}].` } });
      return `${from.name} merged into ${into.name}: ${mems.length} memories, ${skills.count} skills, ${reviews.count} reviews moved.${from.isBuilder ? ` ${into.name} is now Station Chief.` : ""} A backup of both is saved.`;
    }
    case "council_open": {
      const c = await prisma.council.create({ data: { topic: String(a.topic).slice(0, 200) } });
      return `Council opened (council_id: ${c.id}).`;
    }
    case "council_say": {
      const ag = await agentByName(a.agent);
      const c = a.council_id ? await prisma.council.findUnique({ where: { id: String(a.council_id) } }) : await prisma.council.findFirst({ where: { status: "open" }, orderBy: { createdAt: "desc" } });
      if (!c) return "No open council. Use council_open first.";
      const kind = pickEnum(a.kind, ["say", "finding", "bug", "idea", "vote", "decision"] as const) ?? "say";
      await prisma.councilPost.create({ data: { councilId: c.id, agentId: ag.id, kind, text: String(a.text).slice(0, 4000), link: String(a.link ?? "") } });
      await prisma.council.update({ where: { id: c.id }, data: { updatedAt: new Date() } });
      await think(ag.id, `Council (${c.topic}): ${String(a.text).slice(0, 300)}`, kind === "decision" || kind === "vote" ? "decision" : "thought");
      return "Said in the council.";
    }
    case "council_read": {
      const c = a.council_id ? await prisma.council.findUnique({ where: { id: String(a.council_id) }, include: { posts: { include: { agent: true }, orderBy: { createdAt: "asc" } } } })
        : await prisma.council.findFirst({ orderBy: { createdAt: "desc" }, include: { posts: { include: { agent: true }, orderBy: { createdAt: "asc" } } } });
      if (!c) return "No councils yet.";
      return [`Council: ${c.topic} [${c.status}] (id ${c.id})`, ...c.posts.map((p) => `${p.agent?.name ?? "?"} [${p.kind}]: ${p.text}${p.link ? ` (${p.link})` : ""}`), c.summary ? `Summary: ${c.summary}` : ""].filter(Boolean).join("\n");
    }
    case "council_close": {
      const c = a.council_id ? await prisma.council.findUnique({ where: { id: String(a.council_id) } }) : await prisma.council.findFirst({ where: { status: "open" }, orderBy: { createdAt: "desc" } });
      if (!c) return "No open council.";
      await prisma.council.update({ where: { id: c.id }, data: { status: "closed", summary: String(a.summary) } });
      return "Council closed.";
    }
    case "game_account": {
      const ag = await agentByName(a.agent);
      const r = await botAccount(ag.id, ag.name);
      await think(ag.id, `Signed in to Embervale online as ${r.player.name}`, "decision");
      return JSON.stringify({ name: r.player.name, token: r.token });
    }
    case "game_online": {
      const o = await onlineOverview();
      return [
        `${o.players} accounts · ${o.online.length} online now`,
        ...o.online.map((p) => `- ${p.name}${p.isBot ? " (bot)" : ""} LV${p.level} ${p.hp}/${p.maxHp} HP in ${p.zone || "menu"}`),
        ...o.parties.map((p) => `Party ${p.code} [${p.status}] ${p.dungeon} boss ${p.bossDamage}/${p.bossMax || "?"} · ${p.members.map((m) => m.name).join(", ")}`),
      ].join("\n");
    }
    case "think": {
      const agent = await agentByName(a.agent);
      await think(agent.id, String(a.text ?? ""), pickEnum(a.kind, ["thought", "plan", "decision"] as const) ?? "thought");
      return "Posted to the thinking feed.";
    }
    case "station_report": {
      const r = await stationReport();
      const lines = [
        `Idle agents: ${r.idle.map((x) => x.name).join(", ") || "none"}`,
        `Reviews waiting: ${r.pending} · Messages new: ${r.inboxNew}, drafted: ${r.inboxDrafted} · Posts queued: ${r.posts.length}${r.overdue.length ? ` (${r.overdue.length} overdue)` : ""}`,
        `Treasury: this month ${money(r.treasury.month.income)} in, ${money(r.treasury.month.costs)} out, profit ${money(r.treasury.month.profit)} · all time profit ${money(r.treasury.profit)}`,
        r.biz.length ? "Businesses:\n" + r.biz.map((b) => `- ${b.name} [${b.verdict.toUpperCase()}] ${b.why} Crew: ${b.crew.map((c) => c.name).join(", ") || "none"}`).join("\n") : "Businesses: none yet (add_business).",
        r.plans.length ? "Open War Room plans:\n" + r.plans.map((p) => `- ${p.verdict.toUpperCase()}: ${p.title}`).join("\n") : "",
      ];
      return lines.filter(Boolean).join("\n");
    }
    case "list_businesses": {
      const b = await businessStats();
      return b.length ? b.map((x) => `${x.name} (${x.kind || "business"}, ${x.status}) — 30d: ${money(x.income30)} in, ${money(x.costs30)} out · all time ${money(x.total)} · ${x.verdict.toUpperCase()}: ${x.why} · crew: ${x.crew.map((c) => c.name).join(", ") || "none"}`).join("\n") : "No businesses yet.";
    }
    case "add_business":
    case "update_business": {
      const crewNames = a.crew ? String(a.crew).split(",").map((x) => x.trim()).filter(Boolean) : null;
      const crew = crewNames ? await Promise.all(crewNames.map((n) => agentByName(n))) : null;
      const data = {
        ...(a.kind !== undefined ? { kind: String(a.kind) } : {}),
        ...(a.description !== undefined ? { description: String(a.description) } : {}),
        ...(a.url !== undefined ? { url: String(a.url) } : {}),
        ...(pickEnum(a.status, ["active", "paused", "stopped"] as const) ? { status: a.status } : {}),
      };
      if (name === "add_business") {
        const b = await prisma.business.create({ data: { name: String(a.name).trim(), ...data, ...(crew ? { crew: { connect: crew.map((c) => ({ id: c.id })) } } : {}) } });
        return `Business "${b.name}" added. It has its own Factory room now.`;
      }
      const b = await businessByName(String(a.name));
      await prisma.business.update({ where: { id: b.id }, data: { ...data, ...(crew ? { crew: { set: crew.map((c) => ({ id: c.id })) } } : {}) } });
      return `Updated "${b.name}".`;
    }
    case "log_money": {
      const biz = a.business ? await businessByName(String(a.business)) : null;
      const ag = a.agent ? await agentByName(a.agent) : null;
      const { entry, paid } = await logMoney({
        amountCents: toCents(a.amount), businessId: biz?.id, agentId: ag?.id,
        category: a.category ? String(a.category) : undefined, note: a.note ? String(a.note) : undefined,
        monthly: a.monthly === true, at: a.date ? new Date(String(a.date)) : undefined,
      });
      return `Logged ${money(entry.amountCents)}${biz ? ` for ${biz.name}` : ""}.${paid.length ? ` Paid into ${paid.length} bank account(s).` : entry.monthly ? " Counted as a monthly station cost." : " Station money (no crew to pay)."}`;
    }
    case "bank_statement": {
      const ag = await agentByName(a.agent);
      const b = await bankFor(ag.id, 15);
      return `${ag.name}: balance ${money(b.balance)} (earned ${money(b.earned)} total)\n` + (b.txns.map((t) => `${t.at.toISOString().slice(0, 10)}  ${money(t.amountCents)}  ${t.note}`).join("\n") || "No transactions yet.");
    }
    case "add_message": {
      const biz = a.business ? await businessByName(String(a.business)) : null;
      const m = await prisma.inboxMessage.create({ data: { channel: pickEnum(a.channel, ["email", "etsy", "tiktok", "fiverr", "other"] as const) ?? "other", sender: String(a.sender ?? ""), subject: String(a.subject ?? ""), body: String(a.body), businessId: biz?.id } });
      return `Added to the inbox (message_id: ${m.id}). Draft a reply with draft_reply.`;
    }
    case "list_messages": {
      const st = pickEnum(a.status, ["new", "drafted", "done", "ignored"] as const);
      const rows = await prisma.inboxMessage.findMany({ where: st ? { status: st } : { status: { in: ["new", "drafted"] } }, orderBy: { receivedAt: "desc" }, take: 30 });
      return rows.map((m) => `[${m.id}] ${m.status.toUpperCase()} ${m.channel} from ${m.sender || "?"}: ${m.subject || m.body.slice(0, 80)}`).join("\n") || "Inbox is empty.";
    }
    case "draft_reply": {
      const ag = await agentByName(a.agent);
      await prisma.inboxMessage.update({ where: { id: String(a.message_id) }, data: { draft: String(a.draft), agentId: ag.id, status: "drafted" } });
      await think(ag.id, `Drafted a reply to message ${a.message_id}`, "decision");
      return "Draft saved. The owner will review and send it.";
    }
    case "schedule_post": {
      const biz = a.business ? await businessByName(String(a.business)) : null;
      const ag = a.agent ? await agentByName(a.agent) : null;
      const when = a.when ? new Date(String(a.when)) : null;
      const p = await prisma.post.create({ data: { title: String(a.title), channel: String(a.channel ?? "other"), caption: String(a.caption ?? ""), filePath: String(a.file ?? ""), scheduledAt: when, status: when ? "scheduled" : "draft", businessId: biz?.id, agentId: ag?.id } });
      return `Added to the Publishing Bay (post_id: ${p.id})${when ? ` for ${when.toISOString()}` : " as a draft"}.`;
    }
    case "list_posts": {
      const rows = await prisma.post.findMany({ where: { status: { not: "posted" } }, orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }], take: 40 });
      return rows.map((p) => `[${p.id}] ${p.status.toUpperCase()} ${p.channel} ${p.scheduledAt ? p.scheduledAt.toISOString().slice(0, 16) : "(no date)"} — ${p.title}`).join("\n") || "Nothing scheduled.";
    }
    case "mark_posted": {
      await prisma.post.update({ where: { id: String(a.post_id) }, data: { status: "posted" } });
      return "Marked as posted.";
    }
    case "war_room": {
      const [b, plans] = await Promise.all([businessStats(), prisma.plan.findMany({ where: { status: "open" }, include: { agent: true }, orderBy: { createdAt: "desc" }, take: 20 })]);
      return [
        b.length ? b.map((x) => `${x.verdict.toUpperCase()} — ${x.name}: ${x.why}`).join("\n") : "No businesses yet.",
        plans.length ? "Open plans:\n" + plans.map((p) => `- [${p.verdict}] ${p.title}${p.note ? `: ${p.note}` : ""}${p.agent ? ` (${p.agent.name})` : ""}`).join("\n") : "No open plans.",
      ].join("\n\n");
    }
    case "add_plan": {
      const biz = a.business ? await businessByName(String(a.business)) : null;
      const ag = a.agent ? await agentByName(a.agent) : null;
      const verdict = pickEnum(a.verdict, ["keep", "watch", "pivot", "start"] as const) ?? "watch";
      await prisma.plan.create({ data: { verdict, title: String(a.title), note: String(a.note ?? ""), businessId: biz?.id, agentId: ag?.id } });
      if (ag) await think(ag.id, `War Room call: ${verdict.toUpperCase()} — ${a.title}`, "decision");
      return "On the War Room board.";
    }
    case "search_archives": {
      const q = String(a.query ?? "").trim();
      const where = { contains: q, mode: "insensitive" as const };
      const [mem, th, act, rev, pl] = await Promise.all([
        prisma.memory.findMany({ where: { content: where }, include: { agent: true }, take: 15, orderBy: { createdAt: "desc" } }),
        prisma.thought.findMany({ where: { text: where }, include: { agent: true }, take: 10, orderBy: { createdAt: "desc" } }),
        prisma.activity.findMany({ where: { text: where }, include: { agent: true }, take: 10, orderBy: { createdAt: "desc" } }),
        prisma.review.findMany({ where: { OR: [{ title: where }, { feedback: where }, { summary: where }] }, include: { agent: true }, take: 10, orderBy: { createdAt: "desc" } }),
        prisma.plan.findMany({ where: { OR: [{ title: where }, { note: where }] }, take: 10, orderBy: { createdAt: "desc" } }),
      ]);
      const d = (x: Date) => x.toISOString().slice(0, 10);
      const out = [
        ...mem.map((m) => `${d(m.createdAt)} MEMORY (${m.agent?.name ?? "shared"}): ${m.content}`),
        ...th.map((t) => `${d(t.createdAt)} THOUGHT (${t.agent.name}): ${t.text.slice(0, 200)}`),
        ...act.map((t) => `${d(t.createdAt)} ACTIVITY (${t.agent.name}): ${t.text}`),
        ...rev.map((r) => `${d(r.createdAt)} REVIEW ${r.status} (${r.agent.name}): ${r.title}${r.feedback ? ` — ${r.feedback}` : ""}`),
        ...pl.map((p) => `${d(p.createdAt)} PLAN [${p.verdict}]: ${p.title} ${p.note}`),
      ];
      return out.join("\n") || `Nothing found for "${q}".`;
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
    case "agent_backup": {
      if (a.agent) { const x = await agentByName(a.agent); const sn = await snapshotAgent(x.id, "manual"); return `Saved a copy of ${x.name} (${sn.memories} memories). id: ${sn.id}`; }
      return `Saved a copy of all ${await snapshotAll("manual")} agents.`;
    }
    case "agent_backups": {
      let where: Prisma.AgentSnapshotWhereInput;
      if (a.deleted === true) { const ids = (await prisma.agent.findMany({ select: { id: true } })).map((x) => x.id); where = { agentId: { notIn: ids } }; }
      else { const x = await agentByName(a.agent); where = { agentId: x.id }; }
      const rows = await prisma.agentSnapshot.findMany({ where, orderBy: { createdAt: "desc" }, take: 20 });
      return rows.map((r) => `${r.id} · ${r.agentName} · ${r.createdAt.toISOString().slice(0, 16)} · ${r.reason} · ${r.memories} memories`).join("\n") || "No copies.";
    }
    case "agent_restore": {
      const r = await restoreSnapshot(String(a.snapshot_id));
      return `${r.recreated ? "Brought back" : "Restored"} ${r.agent} from ${r.from.toISOString().slice(0, 16)} (${r.memories} memories).`;
    }
    case "engine_board": return engineBoard();
    case "engine_task": return engineTask(a);
    case "engine_bench": return engineBench(a);
    case "crew_autopilot": {
      if (a.start === true) {
        const run = await startAutopilot(Number(a.minutes) || 3);
        waitUntil(runAutopilot(run.id));
        return `Autopilot started. Ends at ${run.endsAt.toISOString()}. Watch: /autopilot`;
      }
      const v = await autopilotView();
      if (!v.run) return "No autopilot session yet.";
      return [
        `Run ${v.run.status}, turns ${v.run.turns}, ends ${v.run.endsAt}`,
        ...(v.run.log.length ? ["Problems:", ...v.run.log] : []),
        "Council:", ...v.posts.map((p) => `- ${p.name} [${p.kind}]: ${p.text}`),
        "Learned:", ...v.learned.map((m) => `- ${m.name} (${m.kind}): ${m.text}`),
      ].join("\n");
    }
    case "run_agent_on_api": {
      if (!apiConfigured()) return "The app has no Claude API key yet, so agents can't run on their own. Do the work yourself with become_agent instead.";
      const x = await agentByName(a.agent);
      if (a.background) {
        const gen = runAgent({ agentId: x.id, conversationId: a.conversation_id ?? null, userText: String(a.message ?? "") });
        const first = await gen.next();
        const cid = !first.done && first.value.type === "conversation" ? first.value.id : "";
        waitUntil((async () => { for await (const ev of gen) void ev; })().catch(() => {}));
        return `${x.name} started working in the background. Check back with agent_reply.\n[conversation_id: ${cid}]`;
      }
      const r = await askAgent(x.id, String(a.message ?? ""), a.conversation_id ?? null);
      return `${r.text || "(no text reply)"}${r.errors.length ? `\nErrors: ${r.errors.join("; ")}` : ""}\n[conversation_id: ${r.conversationId}]`;
    }
    case "agent_reply": {
      const x = await agentByName(a.agent);
      const c = await prisma.conversation.findFirst({ where: { agentId: x.id, ...(a.conversation_id ? { id: String(a.conversation_id) } : {}) }, orderBy: { updatedAt: "desc" } });
      if (!c) return `${x.name} has no chats yet.`;
      const msgs = (c.messages as unknown as { role: string; content: unknown }[]) ?? [];
      const last = [...msgs].reverse().find((m) => m.role === "assistant");
      const text = !last ? "" : typeof last.content === "string" ? last.content
        : (last.content as { type: string; text?: string }[]).filter((b) => b.type === "text").map((b) => b.text).join("\n");
      const ag = await prisma.agent.findUnique({ where: { id: x.id }, select: { status: true, statusDetail: true } });
      const busy = ag && ag.status !== "idle";
      return `${busy ? `${x.name} is still working (${ag?.statusDetail}).` : `${x.name} is done.`}\n\n${text || "(no answer yet)"}\n[conversation_id: ${c.id}]`;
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
      return reply({ tools: [...TOOLS, ...OPS_TOOLS] });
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
