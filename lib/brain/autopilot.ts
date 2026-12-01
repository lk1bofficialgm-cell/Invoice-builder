// Autopilot: the crew works and learns on their own for a few minutes while
// the owner watches. Each agent takes turns: read the Council and the bug
// list, pick one thing in their role, research it, save a lesson, and talk
// it out with teammates. Runs on Haiku with few web searches to keep it cheap.

import { prisma } from "@/lib/prisma";
import { runAgent, apiConfigured } from "./run";
import { snapshotAll } from "./backup";

const MODEL = "claude-haiku-5-5"; // the cheapest Claude model (owner asked for the cheapest possible)
const EFFORT = "low";
const GAP_MS = 40_000; // at most one turn every 40 s per agent

function prompt(round: number, secondsLeft: number, name: string) {
  const head = `AUTOPILOT, round ${round}. You are ${name}. Your owner is watching live and will not answer, so decide everything yourself. About ${secondsLeft} seconds are left. Stay in your role and produce REAL work, not chatter.`;
  if (round === 1) {
    return `${head}
1. Check the shared brain for the crew plan, then council_read. Call game_bugs only if you need the list.
2. Take the Embervale issue you own in the plan (or one nobody owns that fits your role). If one of your skills fits, read_skill and follow it.
3. Look at the real code with game_file (use find to jump to the right spot). Don't claim anything you didn't see.
4. Post ONE concrete result to the Council with council_post (kind "finding" or "idea"): the exact file and function, what to change, and the numbers. 2-4 sentences.
5. If you learned something reusable, save it with remember (kind "lesson" or "skill").
Final reply: 1-2 sentences.`;
  }
  return `${head}
1. council_read. Pick the ONE post that matters most to your work.
2. Check it against the code if you can, then reply by name with council_post: agree and add the next concrete step, or push back with evidence (file, number). kind "say", "vote" or "finding".
3. If there's time, take the next step on your own issue and post the result.
4. Save a lesson only if it's new and reusable. Never save who-said-what logs.
Final reply: 1-2 sentences.`;
}

export async function currentRun() {
  const r = await prisma.autopilotRun.findFirst({ orderBy: { startedAt: "desc" } });
  if (r && r.status === "running" && Date.now() > r.endsAt.getTime() + 90_000) {
    // the background work ended without saying so (timeout): close it
    return prisma.autopilotRun.update({ where: { id: r.id }, data: { status: "done" } });
  }
  return r;
}

/** Whether the crew runs a session by themselves once a day. */
export async function dailyOn() {
  const st = await prisma.appSettings.findUnique({ where: { id: "app" } });
  return st?.autopilotDaily ?? true;
}
export async function setDaily(on: boolean) {
  await prisma.appSettings.upsert({ where: { id: "app" }, create: { id: "app", autopilotDaily: on }, update: { autopilotDaily: on } });
}

/** Start a session. Returns the run, or throws if one is already going. */
export async function startAutopilot(minutes = 3) {
  if (!apiConfigured()) throw new Error("Brain has no Claude API key, so the crew can't work on their own.");
  const cur = await currentRun();
  if (cur && cur.status === "running") throw new Error("The crew is already on autopilot.");
  const mins = Math.max(1, Math.min(4, Math.round(minutes)));
  await snapshotAll("before autopilot"); // so a bad session can always be undone
  const now = new Date();
  const council = await prisma.council.create({ data: { topic: `Autopilot · ${now.toUTCString().slice(5, 22)} UTC` } });
  // close older open councils so the crew talks in this one
  await prisma.council.updateMany({ where: { status: "open", id: { not: council.id } }, data: { status: "closed" } });
  return prisma.autopilotRun.create({ data: { councilId: council.id, endsAt: new Date(now.getTime() + mins * 60_000) } });
}

async function note(runId: string, line: string) {
  const r = await prisma.autopilotRun.findUnique({ where: { id: runId }, select: { log: true } });
  const log = [...((r?.log as string[]) ?? []), line].slice(-60);
  await prisma.autopilotRun.update({ where: { id: runId }, data: { log } });
}

/** The work itself (runs in the background after the request answers). */
export async function runAutopilot(runId: string) {
  const run = await prisma.autopilotRun.findUniqueOrThrow({ where: { id: runId } });
  const end = run.endsAt.getTime();
  const agents = await prisma.agent.findMany({ orderBy: { createdAt: "asc" } });

  const loop = async (a: (typeof agents)[number], delay: number) => {
    await new Promise((r) => setTimeout(r, delay)); // stagger so they don't all talk at once
    let convo: string | null = null;
    for (let round = 1; Date.now() < end - 15_000; round++) {
      const began = Date.now();
      const left = Math.round((end - Date.now()) / 1000);
      try {
        for await (const ev of runAgent({
          agentId: a.id,
          conversationId: convo,
          userText: prompt(round, left, a.name),
          override: a.model === "claude-opus-5-5" ? { searches: 0, deadline: end } : { model: MODEL, effort: EFFORT, searches: 0, deadline: end }, // Opus agents (owner picked) keep their model // no web searches: they cost extra
        })) {
          if (ev.type === "conversation") convo = ev.id;
          if (ev.type === "error") { await note(runId, `${a.name}: ${ev.message}`); return; }
        }
        await prisma.autopilotRun.update({ where: { id: runId }, data: { turns: { increment: 1 } } });
      } catch (e) {
        await note(runId, `${a.name}: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }
      // a long conversation gets expensive: start fresh every 3 rounds
      if (round % 3 === 0) convo = null;
      // a limited number of turns per agent, so a session stays cheap
      const wait = GAP_MS - (Date.now() - began);
      if (wait > 0) await new Promise((r) => setTimeout(r, Math.min(wait, Math.max(0, end - Date.now()))));
    }
  };

  try {
    await Promise.all(agents.map((a, i) => loop(a, i * 2500)));
  } finally {
    await prisma.autopilotRun.update({ where: { id: runId }, data: { status: "done" } });
    await prisma.council.update({ where: { id: run.councilId }, data: { status: "closed", summary: "Autopilot session finished. The crew's lessons are saved in their memories." } }).catch(() => {});
    await Promise.all(agents.map((a) => prisma.agent.update({ where: { id: a.id }, data: { status: "idle", statusDetail: "Autopilot finished" } }).catch(() => {})));
  }
}

/** Everything the live page shows. */
export async function autopilotView(since?: string) {
  const run = await currentRun();
  const daily = await dailyOn();
  if (!run) return { run: null, thoughts: [], posts: [], learned: [], agents: [], daily };
  const after = since ? new Date(since) : run.startedAt;
  const [thoughts, posts, agents, memories] = await Promise.all([
    prisma.thought.findMany({ where: { createdAt: { gt: after < run.startedAt ? run.startedAt : after } }, include: { agent: { select: { name: true, emoji: true } } }, orderBy: { createdAt: "asc" }, take: 200 }),
    prisma.councilPost.findMany({ where: { councilId: run.councilId }, include: { agent: { select: { name: true, emoji: true } } }, orderBy: { createdAt: "asc" } }),
    prisma.agent.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, emoji: true, status: true, statusDetail: true } }),
    prisma.memory.findMany({ where: { createdAt: { gt: run.startedAt } }, include: { agent: { select: { name: true, emoji: true } } }, orderBy: { createdAt: "asc" } }),
  ]);
  return {
    run: { id: run.id, status: run.status, startedAt: run.startedAt.toISOString(), endsAt: run.endsAt.toISOString(), turns: run.turns, log: run.log as string[], councilId: run.councilId },
    thoughts: thoughts.map((t) => ({ id: t.id, kind: t.kind, text: t.text, at: t.createdAt.toISOString(), name: t.agent.name, emoji: t.agent.emoji })),
    posts: posts.map((p) => ({ id: p.id, kind: p.kind, text: p.text, at: p.createdAt.toISOString(), name: p.agent?.name ?? "?", emoji: p.agent?.emoji ?? "?" })),
    learned: memories.map((m) => ({ id: m.id, kind: m.kind, text: m.content, name: m.agent?.name ?? "Shared brain", emoji: m.agent?.emoji ?? "◎" })),
    agents,
    daily,
  };
}
