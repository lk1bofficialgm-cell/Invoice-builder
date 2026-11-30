// Autopilot: the crew works and learns on their own for a few minutes while
// the owner watches. Each agent takes turns: read the Council and the bug
// list, pick one thing in their role, research it, save a lesson, and talk
// it out with teammates. Runs on Haiku with few web searches to keep it cheap.

import { prisma } from "@/lib/prisma";
import { runAgent, apiConfigured } from "./run";

const MODEL = "claude-haiku-5-5";

function prompt(round: number, secondsLeft: number, name: string) {
  const head = `AUTOPILOT, round ${round}. Your owner is watching you work live and will not answer, so decide everything yourself. About ${secondsLeft} seconds are left in this session. Stay in your role.`;
  if (round === 1) {
    return `${head}
1. Call game_bugs and council_read to see what's going on.
2. Pick ONE problem in Embervale that fits your role. Say which one and why in a sentence.
3. Learn something that helps: one web_search at most, or read the game code with game_file.
4. Save what you learned with remember (kind "lesson" or "skill"), written so you can use it next time.
5. Post your idea to the Council with council_post (kind "idea" or "finding"), 1-3 sentences.
Keep your final reply to 2 sentences.`;
  }
  return `${head}
1. council_read: see what your teammates posted since you last looked.
2. Reply to ONE teammate by name with council_post: agree and build on it, or push back with a reason (kind "say" or "vote").
3. Only if you learned something truly NEW from them, save it with remember. Don't save what you already remember.
4. If you have time, take one more step on your own problem (one web_search or game_file at most) and post the result.
Keep your final reply to 2 sentences. You are ${name}.`;
}

export async function currentRun() {
  const r = await prisma.autopilotRun.findFirst({ orderBy: { startedAt: "desc" } });
  if (r && r.status === "running" && Date.now() > r.endsAt.getTime() + 90_000) {
    // the background work ended without saying so (timeout): close it
    return prisma.autopilotRun.update({ where: { id: r.id }, data: { status: "done" } });
  }
  return r;
}

/** Start a session. Returns the run, or throws if one is already going. */
export async function startAutopilot(minutes = 3) {
  if (!apiConfigured()) throw new Error("Brain has no Claude API key, so the crew can't work on their own.");
  const cur = await currentRun();
  if (cur && cur.status === "running") throw new Error("The crew is already on autopilot.");
  const mins = Math.max(1, Math.min(4, Math.round(minutes)));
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
          override: { model: MODEL, effort: "low", searches: 1, deadline: end },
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
      // at most one turn every 25 s per agent, so a session stays cheap
      const wait = 25_000 - (Date.now() - began);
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
  if (!run) return { run: null, thoughts: [], posts: [], learned: [], agents: [] };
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
  };
}
