// Embervale online: accounts, sessions, presence and parties.
// Public API (the game runs on other websites), so every input is checked.

import { randomBytes, scryptSync, timingSafeEqual, createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { hit, clear, RateLimited } from "@/lib/rate-limit";

export class GameError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const ONLINE_MS = 12_000; // a player counts as online if seen in the last 12 s

export function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = scryptSync(pw, salt, 32);
  return `s1$${salt.toString("hex")}$${key.toString("hex")}`;
}
function checkPassword(pw: string, stored: string) {
  const [v, salt, key] = stored.split("$");
  if (v !== "s1" || !salt || !key) return false;
  const got = scryptSync(pw, Buffer.from(salt, "hex"), 32);
  const want = Buffer.from(key, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function newSession(playerId: string) {
  const token = randomBytes(32).toString("base64url");
  await prisma.gameSession.create({ data: { tokenHash: sha(token), playerId } });
  return token;
}

export async function playerFromToken(token: string | null | undefined) {
  if (!token) throw new GameError("Not signed in", 401);
  const s = await prisma.gameSession.findUnique({ where: { tokenHash: sha(token) }, include: { player: true } });
  if (!s) throw new GameError("Session expired. Sign in again.", 401);
  return s.player;
}

export function publicPlayer(p: { id: string; name: string; level: number; isBot: boolean; partyId: string | null }) {
  return { id: p.id, name: p.name, level: p.level, isBot: p.isBot, partyId: p.partyId };
}

export async function signup(name: string, password: string, ip = "unknown") {
  await limited(`game-signup:${ip}`, 8, 60 * 60_000); // 8 new accounts per hour per IP
  name = String(name ?? "").trim();
  password = String(password ?? "");
  if (!NAME_RE.test(name)) throw new GameError("Names are 3-16 letters, numbers or _");
  if (password.length < 6 || password.length > 128) throw new GameError("Password must be at least 6 characters");
  const taken = await prisma.gamePlayer.findUnique({ where: { nameKey: name.toLowerCase() } });
  if (taken) throw new GameError("That name is taken");
  const p = await prisma.gamePlayer.create({ data: { name, nameKey: name.toLowerCase(), passHash: hashPassword(password) } });
  return { token: await newSession(p.id), player: publicPlayer(p) };
}

async function limited(key: string, max: number, ms: number) {
  try { await hit(key, max, ms); } catch (e) { if (e instanceof RateLimited) throw new GameError(e.message, 429); throw e; }
}

export async function login(name: string, password: string, ip = "unknown") {
  const nameKey = String(name ?? "").trim().toLowerCase();
  // 6 wrong tries per account per 15 min, 30 per IP per 15 min
  await limited(`game-login-ip:${ip}`, 30, 15 * 60_000);
  await limited(`game-login:${nameKey}`, 6, 15 * 60_000);
  const p = await prisma.gamePlayer.findUnique({ where: { nameKey } });
  if (!p || !p.passHash || !checkPassword(String(password ?? ""), p.passHash)) throw new GameError("Wrong name or password", 401);
  await clear(`game-login:${nameKey}`);
  return { token: await newSession(p.id), player: publicPlayer(p) };
}

/** A bot agent's account (made by the agent through the Brain MCP tools). */
export async function botAccount(agentId: string, agentName: string) {
  let p = await prisma.gamePlayer.findUnique({ where: { agentId } });
  let base = agentName.replace(/[^A-Za-z0-9_]/g, "").slice(0, 12) || "Bot";
  if (base.length < 3) base = `${base}Bot`;
  const freeName = async () => {
    let name = base, n = 1;
    while (await prisma.gamePlayer.findFirst({ where: { nameKey: name.toLowerCase(), NOT: p ? { id: p.id } : undefined } })) name = `${base}${++n}`;
    return name;
  };
  if (!p) {
    const name = await freeName();
    p = await prisma.gamePlayer.create({ data: { name, nameKey: name.toLowerCase(), isBot: true, agentId } });
  } else if (!p.name.startsWith(base)) {
    // the agent was renamed: its game account follows
    const name = await freeName();
    p = await prisma.gamePlayer.update({ where: { id: p.id }, data: { name, nameKey: name.toLowerCase() } });
  }
  return { token: await newSession(p.id), player: publicPlayer(p), created: true };
}

export async function saveGame(playerId: string, save: unknown) {
  const json = JSON.stringify(save ?? null);
  if (json.length > 200_000) throw new GameError("Save is too big");
  const lvl = Number((save as { lvl?: number })?.lvl) || undefined;
  await prisma.gamePlayer.update({ where: { id: playerId }, data: { save: save as Prisma.InputJsonValue, ...(lvl ? { level: Math.max(1, Math.min(999, Math.round(lvl))) } : {}) } });
}

const num = (v: unknown, lo: number, hi: number, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

type PartyView = { code: string; dungeon: string; bossMax: number; bossDamage: number; status: string; log: string[]; members: { name: string; hp: number; maxHp: number; zone: string; online: boolean; isBot: boolean }[] };

async function partyView(partyId: string | null): Promise<PartyView | null> {
  if (!partyId) return null;
  const p = await prisma.gameParty.findUnique({ where: { id: partyId }, include: { members: true } });
  if (!p) return null;
  const now = Date.now();
  return {
    code: p.code, dungeon: p.dungeon, bossMax: p.bossMax, bossDamage: p.bossDamage, status: p.status,
    log: (p.log as string[]).slice(-6),
    members: p.members.map((m) => ({ name: m.name, hp: m.hp, maxHp: m.maxHp, zone: m.zone, online: now - m.seenAt.getTime() < ONLINE_MS, isBot: m.isBot })),
  };
}

async function partyLog(partyId: string, line: string) {
  const p = await prisma.gameParty.findUnique({ where: { id: partyId }, select: { log: true } });
  const log = [...((p?.log as string[]) ?? []), line].slice(-30);
  await prisma.gameParty.update({ where: { id: partyId }, data: { log } });
}

/**
 * One presence update (a few times a second): store where I am and what I'm
 * doing, add my boss damage to the party, and get back everyone near me.
 */
export async function tick(playerId: string, b: Record<string, unknown>) {
  const zone = String(b.zone ?? "").slice(0, 40);
  const me = await prisma.gamePlayer.update({
    where: { id: playerId },
    data: {
      zone,
      x: num(b.x, -500, 500), z: num(b.z, -500, 500), face: num(b.face, -10, 10),
      hp: Math.round(num(b.hp, 0, 100000)), maxHp: Math.round(num(b.maxHp, 1, 100000, 100)),
      anim: String(b.anim ?? "idle").slice(0, 16), tier: Math.round(num(b.tier, 0, 3)),
      level: Math.round(num(b.level, 1, 999, 1)),
      seenAt: new Date(),
    },
  });

  // Shared boss: everyone in the party hits the same health bar
  if (me.partyId) {
    const party = await prisma.gameParty.findUnique({ where: { id: me.partyId }, include: { members: true } });
    if (party && zone === `dungeon:${party.dungeon}` && party.status !== "won") {
      const dmg = Math.round(num(b.bossDmg, 0, 5000));
      const base = Math.round(num(b.bossBase, 0, 100000));
      if (base > 0 && party.bossMax === 0) {
        // more players, more boss health (but each extra player adds only 60%)
        const n = Math.max(1, party.members.length);
        await prisma.gameParty.update({ where: { id: party.id }, data: { bossMax: Math.round(base * (1 + 0.6 * (n - 1))), status: "fighting" } });
        await partyLog(party.id, `${me.name} found the boss!`);
      }
      if (dmg > 0) {
        const up = await prisma.gameParty.update({ where: { id: party.id }, data: { bossDamage: { increment: dmg } } });
        if (up.bossMax > 0 && up.bossDamage >= up.bossMax && up.status !== "won") {
          const won = await prisma.gameParty.updateMany({ where: { id: party.id, status: { not: "won" } }, data: { status: "won", wonAt: new Date() } });
          if (won.count) await partyLog(party.id, `${me.name} landed the final blow. The party beat the boss!`);
        }
      }
    }
  }

  const since = new Date(Date.now() - ONLINE_MS);
  const others = zone
    ? await prisma.gamePlayer.findMany({
        where: { zone, seenAt: { gt: since }, id: { not: playerId } },
        select: { name: true, x: true, z: true, face: true, hp: true, maxHp: true, anim: true, tier: true, level: true, isBot: true, partyId: true },
        take: 30,
      })
    : [];
  return { others: others.map((o) => ({ ...o, mate: !!me.partyId && o.partyId === me.partyId })), party: await partyView(me.partyId) };
}

function partyCode() {
  const A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(5), (b) => A[b % A.length]).join("");
}

export async function createParty(playerId: string, dungeon = "crypt") {
  const me = await prisma.gamePlayer.findUniqueOrThrow({ where: { id: playerId } });
  const p = await prisma.gameParty.create({ data: { code: partyCode(), leaderId: playerId, dungeon: String(dungeon).slice(0, 20), log: [`${me.name} started the party`] } });
  await prisma.gamePlayer.update({ where: { id: playerId }, data: { partyId: p.id } });
  return partyView(p.id);
}

export async function joinParty(playerId: string, code: string) {
  const p = await prisma.gameParty.findUnique({ where: { code: String(code ?? "").trim().toUpperCase() }, include: { members: true } });
  if (!p) throw new GameError("No party with that code");
  if (p.members.length >= 8 && !p.members.some((m) => m.id === playerId)) throw new GameError("That party is full");
  const me = await prisma.gamePlayer.update({ where: { id: playerId }, data: { partyId: p.id } });
  await partyLog(p.id, `${me.name} joined`);
  return partyView(p.id);
}

export async function leaveParty(playerId: string) {
  const me = await prisma.gamePlayer.findUniqueOrThrow({ where: { id: playerId } });
  if (me.partyId) await partyLog(me.partyId, `${me.name} left`);
  await prisma.gamePlayer.update({ where: { id: playerId }, data: { partyId: null } });
  return null;
}

/** For the Brain owner: who has accounts, who is online, parties. */
export async function onlineOverview() {
  const since = new Date(Date.now() - ONLINE_MS);
  const [players, online, parties] = await Promise.all([
    prisma.gamePlayer.count(),
    prisma.gamePlayer.findMany({ where: { seenAt: { gt: since } }, select: { name: true, zone: true, level: true, isBot: true, hp: true, maxHp: true } }),
    prisma.gameParty.findMany({ orderBy: { createdAt: "desc" }, take: 5, include: { members: { select: { name: true, isBot: true } } } }),
  ]);
  return { players, online, parties };
}
