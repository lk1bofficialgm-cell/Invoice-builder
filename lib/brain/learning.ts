// Levels and learning health.
// XP only comes from real learning: lessons saved, work you approved, skills
// you approved, and mistakes that were turned into lessons. An agent that
// works but doesn't learn earns nothing, and the health checks flag it.

import { prisma } from "@/lib/prisma";
import { agentBrief } from "./run";

export const XP = {
  lesson: 30, // a correction it saved
  skill: 40, // a skill memory
  fact: 10, // facts and preferences
  approved: 50, // work you approved
  learnedFromMistake: 20, // a rejection that became a lesson
  skillApproved: 80, // a skill you approved
} as const;

export const RANKS = ["Rookie", "Cadet", "Operator", "Specialist", "Veteran", "Elite", "Master", "Legend"];

/** Total XP needed to reach a level. L1 = 0, L2 = 100, L3 = 300, L4 = 600, ... */
export function xpFor(level: number) {
  return (50 * (level - 1) * level);
}
export function levelFor(xp: number) {
  let l = 1;
  while (xpFor(l + 1) <= xp) l++;
  return l;
}
export function rankFor(level: number) {
  return RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / 2))];
}

export type Check = { id: string; label: string; state: "ok" | "warn" | "bad"; detail: string; fix?: string };

export type Learning = {
  agentId: string;
  name: string;
  emoji: string;
  xp: number;
  level: number;
  rank: string;
  /** XP into this level and needed for the next */
  into: number;
  need: number;
  breakdown: { label: string; count: number; xp: number }[];
  /** XP gained per day, last 14 days (oldest first) */
  daily: number[];
  xpWeek: number;
  recentLessons: { content: string; kind: string; source: string; at: string }[];
  checks: Check[];
  health: "ok" | "warn" | "bad";
};

const DAY = 86400000;
const BRIEF_LIMIT = 200; // how many memories are loaded into an agent's brief (see run.ts)

export async function getLearning(): Promise<{ agents: Learning[]; system: Check[] }> {
  const [agents, memories, reviews, skills, activities, chats] = await Promise.all([
    prisma.agent.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.memory.findMany({ where: { agentId: { not: null } }, orderBy: { createdAt: "desc" } }),
    prisma.review.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.skill.findMany({ where: { agentId: { not: null } } }),
    prisma.activity.findMany({ where: { createdAt: { gt: new Date(Date.now() - 14 * DAY) } }, select: { agentId: true, createdAt: true, text: true } }),
    prisma.conversation.groupBy({ by: ["agentId"], _max: { updatedAt: true } }),
  ]);
  const now = Date.now();
  const dayIdx = (d: Date) => 13 - Math.floor((now - d.getTime()) / DAY);

  const out: Learning[] = [];
  for (const a of agents) {
    const mem = memories.filter((m) => m.agentId === a.id);
    const rev = reviews.filter((r) => r.agentId === a.id);
    const sk = skills.filter((s) => s.agentId === a.id);
    const act = activities.filter((x) => x.agentId === a.id && !x.text.startsWith("Leveled up"));
    // When its memory was last loaded: tracked directly, or seen from a become_agent start or an in-app chat
    const starts = act.filter((x) => x.text.startsWith("Starting:") || x.text === "Getting ready");
    const chatAt = chats.find((c) => c.agentId === a.id)?._max.updatedAt?.getTime() ?? 0;
    const recallAt = Math.max(a.lastRecallAt?.getTime() ?? 0, chatAt, ...starts.map((x) => x.createdAt.getTime()));
    const recalls = Math.max(a.recallCount, starts.length);

    const allLessons = mem.filter((m) => m.kind === "lesson");
    // A lesson from sent-back work only earns XP once later work gets approved (proof it stuck)
    const approvedTimes = rev.filter((r) => r.status === "approved" && r.decidedAt).map((r) => r.decidedAt!.getTime());
    const proven = (t: number) => approvedTimes.some((x) => x > t);
    const isMistakeLesson = (m: (typeof mem)[number]) => m.source === "review" && m.content.startsWith("Owner sent back");
    const unproven = allLessons.filter((m) => isMistakeLesson(m) && !proven(m.createdAt.getTime()));
    const lessons = allLessons.filter((m) => !unproven.includes(m));
    const skillMem = mem.filter((m) => m.kind === "skill");
    const facts = mem.filter((m) => m.kind !== "lesson" && m.kind !== "skill");
    const approved = rev.filter((r) => r.status === "approved");
    const rejected = rev.filter((r) => r.status === "rejected");
    // A rejection only counts if its reason was actually saved as a lesson
    const lessonFor = (r: (typeof rev)[number]) =>
      allLessons.some((m) => m.source === "review" && m.content.includes(`"${r.title}"`));
    const lessonFor2 = (r: (typeof rev)[number]) =>
      allLessons.some((m) => m.source === "review" && m.content.includes(`"${r.title}"`));
    const learnedRejections = rejected.filter((r) => r.feedback && lessonFor2(r) && r.decidedAt && proven(r.decidedAt.getTime()));
    const skillsApproved = sk.filter((s) => s.status === "approved");

    const breakdown = [
      { label: "Lessons saved", count: lessons.length, xp: lessons.length * XP.lesson },
      { label: "Skill notes", count: skillMem.length, xp: skillMem.length * XP.skill },
      { label: "Facts & preferences", count: facts.length, xp: facts.length * XP.fact },
      { label: "Work approved", count: approved.length, xp: approved.length * XP.approved },
      { label: "Mistakes turned into lessons", count: learnedRejections.length, xp: learnedRejections.length * XP.learnedFromMistake },
      { label: "Skills approved", count: skillsApproved.length, xp: skillsApproved.length * XP.skillApproved },
      { label: "Lessons waiting for proof", count: unproven.length, xp: 0 },
    ];
    const xp = breakdown.reduce((s, b) => s + b.xp, 0);
    const level = levelFor(xp);

    // XP per day for the chart
    const daily = Array(14).fill(0) as number[];
    const add = (d: Date | null, v: number) => { if (!d) return; const i = dayIdx(d); if (i >= 0 && i < 14) daily[i] += v; };
    for (const m of mem) if (!unproven.includes(m)) add(m.createdAt, m.kind === "lesson" ? XP.lesson : m.kind === "skill" ? XP.skill : XP.fact);
    for (const r of approved) add(r.decidedAt, XP.approved);
    for (const r of learnedRejections) add(r.decidedAt, XP.learnedFromMistake);
    for (const s of skillsApproved) add(s.updatedAt, XP.skillApproved);
    const xpWeek = daily.slice(7).reduce((s, v) => s + v, 0);

    // ---------- health checks ----------
    const checks: Check[] = [];
    const worked7 = act.filter((x) => now - x.createdAt.getTime() < 7 * DAY);
    const lastWork = act.reduce((m, x) => Math.max(m, x.createdAt.getTime()), 0);
    const newMem7 = mem.filter((m) => now - m.createdAt.getTime() < 7 * DAY).length;
    const decided7 = rev.filter((r) => r.decidedAt && now - r.decidedAt.getTime() < 7 * DAY).length;

    // 1. Is it learning while it works?
    if (worked7.length === 0) {
      checks.push({ id: "learning", label: "Learning while working", state: "ok", detail: "No work in the last 7 days, so nothing to learn from yet." });
    } else if (newMem7 === 0 && decided7 === 0) {
      checks.push({
        id: "learning", label: "Learning while working", state: worked7.length >= 5 ? "bad" : "warn",
        detail: `Did ${worked7.length} things this week but saved no new memories and had no work reviewed.`,
        fix: "Give it feedback (approve or send back its work), or tell it in chat what it should remember.",
      });
    } else {
      checks.push({ id: "learning", label: "Learning while working", state: "ok", detail: `${newMem7} new memories and ${decided7} reviewed jobs this week.` });
    }

    // 2. Does it actually read its memory?
    if (!lastWork) {
      checks.push({ id: "recall", label: "Reads its memory", state: "ok", detail: recalls ? `Memory loaded ${recalls} times.` : "Not used yet." });
    } else if (recallAt === 0) {
      checks.push({
        id: "recall", label: "Reads its memory", state: "warn",
        detail: "It has been working, but its memory was never loaded first.",
        fix: "When Claude Code works as this agent it must call become_agent first. Chatting in the app loads it automatically.",
      });
    } else if (lastWork - recallAt > 12 * 3600000) {
      checks.push({
        id: "recall", label: "Reads its memory", state: "warn",
        detail: "Its latest work happened long after its memory was last loaded, so it may be ignoring what it learned.",
        fix: "Start each Claude Code session with become_agent for this agent.",
      });
    } else {
      checks.push({ id: "recall", label: "Reads its memory", state: "ok", detail: `Memory loaded before work, last ${ago(recallAt)}.` });
    }

    // 3. Do lessons stick? (keeps getting sent back)
    const decided = rev.filter((r) => r.status !== "pending").sort((x, y) => (x.decidedAt?.getTime() ?? 0) - (y.decidedAt?.getTime() ?? 0));
    let streak = 0;
    for (let i = decided.length - 1; i >= 0 && decided[i].status === "rejected"; i--) streak++;
    if (streak >= 3) {
      checks.push({
        id: "sticking", label: "Lessons are sticking", state: "bad",
        detail: `Its last ${streak} jobs were all sent back. The lessons are not changing its work.`,
        fix: "Open the agent, read its lessons, and rewrite them as one clear rule. Or check its instructions.",
      });
    } else if (streak === 2) {
      checks.push({ id: "sticking", label: "Lessons are sticking", state: "warn", detail: "Its last 2 jobs were sent back.", fix: "Watch the next one. If it fails again, make the lesson clearer." });
    } else {
      const last5 = decided.slice(-5);
      const ok = last5.filter((r) => r.status === "approved").length;
      checks.push({ id: "sticking", label: "Lessons are sticking", state: "ok", detail: last5.length ? `${ok} of its last ${last5.length} jobs approved.` : "No reviewed work yet." });
    }

    // 4. Was every "sent back" reason saved as a lesson? (a system check)
    const lost = rejected.filter((r) => r.feedback && !lessonFor(r));
    checks.push(
      lost.length
        ? {
            id: "feedback", label: "Feedback saved as lessons", state: "bad",
            detail: `${lost.length} sent-back reason(s) were never saved as a lesson: ${lost.map((r) => `"${r.title}"`).slice(0, 3).join(", ")}.`,
            fix: "Press “Repair” on the Learning page to save them now.",
          }
        : { id: "feedback", label: "Feedback saved as lessons", state: "ok", detail: rejected.length ? `All ${rejected.length} sent-back reasons became lessons.` : "Nothing sent back yet." },
    );

    // 5. Does all of its memory fit in its brief?
    checks.push(
      mem.length > BRIEF_LIMIT
        ? {
            id: "overflow", label: "All memories fit", state: "warn",
            detail: `It has ${mem.length} memories but only the newest ${BRIEF_LIMIT} are loaded. Old lessons are being forgotten.`,
            fix: "Delete facts it no longer needs, or turn groups of lessons into a skill.",
          }
        : { id: "overflow", label: "All memories fit", state: "ok", detail: `${mem.length} of ${BRIEF_LIMIT} memory slots used.` },
    );

    const health = checks.some((c) => c.state === "bad") ? "bad" : checks.some((c) => c.state === "warn") ? "warn" : "ok";
    out.push({
      agentId: a.id, name: a.name, emoji: a.emoji, xp, level, rank: rankFor(level),
      into: xp - xpFor(level), need: xpFor(level + 1) - xpFor(level),
      breakdown, daily, xpWeek,
      recentLessons: mem.slice(0, 5).map((m) => ({ content: m.content, kind: m.kind, source: m.source, at: m.createdAt.toISOString() })),
      checks, health,
    });
  }

  // ---------- system checks ----------
  const system: Check[] = [];
  // Feedback pipeline: every rejected review with a reason should have a lesson
  const lostAll = out.reduce((s, l) => s + (l.checks.find((c) => c.id === "feedback")?.state === "bad" ? 1 : 0), 0);
  system.push(lostAll
    ? { id: "pipeline", label: "Feedback → lesson pipeline", state: "bad", detail: `${lostAll} agent(s) have feedback that never became a lesson.`, fix: "Press Repair." }
    : { id: "pipeline", label: "Feedback → lesson pipeline", state: "ok", detail: "Every sent-back reason is saved as a lesson." });
  // Self-test: does an agent's newest memory really reach its brief (what it reads before working)?
  const tester = agents
    .map((a) => ({ a, m: memories.find((m) => m.agentId === a.id) }))
    .find((x) => x.m);
  if (tester) {
    try {
      const brief = await agentBrief(tester.a.id, { track: false });
      const okBrief = brief.includes(tester.m!.content.slice(0, 80));
      system.push(okBrief
        ? { id: "brief", label: "Memory reaches the agent", state: "ok", detail: `Tested on ${tester.a.name}: its newest memory is in what it reads before working.` }
        : { id: "brief", label: "Memory reaches the agent", state: "bad", detail: `Tested on ${tester.a.name}: its newest memory is missing from its brief.`, fix: "This is a bug in the app. Ask the Builder to check lib/brain/run.ts." });
    } catch (e) {
      system.push({ id: "brief", label: "Memory reaches the agent", state: "bad", detail: `Could not build a brief: ${(e as Error).message}`, fix: "This is a bug in the app. Ask the Builder to check lib/brain/run.ts." });
    }
  } else {
    system.push({ id: "brief", label: "Memory reaches the agent", state: "ok", detail: "No memories yet to test with." });
  }
  // Orphan memories pointing at deleted agents can't happen (cascade), but check stray shared lessons
  const sharedLessons = await prisma.memory.count({ where: { agentId: null, kind: "lesson" } });
  system.push({ id: "shared", label: "Shared brain", state: "ok", detail: `${sharedLessons} shared lessons every agent reads.` });

  await syncLevels(out);
  return { agents: out, system };
}

/** Save stored levels and post a "Leveled up" event when an agent earns a new level. */
export async function syncLevels(list: Learning[]) {
  const stored = await prisma.agent.findMany({ select: { id: true, level: true } });
  for (const l of list) {
    const s = stored.find((x) => x.id === l.agentId);
    if (!s || s.level === l.level) continue;
    await prisma.agent.update({ where: { id: l.agentId }, data: { level: l.level } });
    // Announce each level only once, even if the level dipped and came back
    const said = await prisma.activity.count({ where: { agentId: l.agentId, text: { startsWith: `Leveled up to ${l.level} ` } } });
    if (l.level > s.level && !said) {
      await prisma.activity.create({ data: { agentId: l.agentId, status: "thinking", text: `Leveled up to ${l.level} · ${l.rank} ⭐` } });
    }
  }
}

/** Fix what can be fixed automatically: save lost feedback as lessons, sync levels. */
export async function repairLearning() {
  const rejected = await prisma.review.findMany({ where: { status: "rejected", NOT: { feedback: "" } } });
  let fixed = 0;
  for (const r of rejected) {
    const has = await prisma.memory.count({ where: { agentId: r.agentId, kind: "lesson", source: "review", content: { contains: `"${r.title}"` } } });
    if (has) continue;
    await prisma.memory.create({ data: { agentId: r.agentId, kind: "lesson", source: "review", content: `Owner sent back "${r.title}": ${r.feedback}`, createdAt: r.decidedAt ?? new Date() } });
    fixed++;
  }
  await getLearning();
  return fixed;
}

function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
