// Public API for Embervale online (accounts, cloud saves, presence, parties).
// The game is hosted on other sites, so this allows cross-origin calls.
// Auth is a bearer token from signup/login; no cookies are used.

import { NextResponse } from "next/server";
import { ipKey } from "@/lib/rate-limit";
import { GameError, createParty, joinParty, leaveParty, login, playerFromToken, publicPlayer, saveGame, signup, tick } from "@/lib/game";

export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: CORS });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > 250_000) return json({ error: "Request too big" }, 413);
    body = JSON.parse(text || "{}");
  } catch {
    return json({ error: "Bad JSON" }, 400);
  }
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "") || null;
  try {
    switch (body.action) {
      case "signup": return json(await signup(String(body.name), String(body.password), ipKey(req.headers)));
      case "login": return json(await login(String(body.name), String(body.password), ipKey(req.headers)));
      case "me": {
        const p = await playerFromToken(token);
        return json({ player: publicPlayer(p), save: p.save ?? null });
      }
      case "save": {
        const p = await playerFromToken(token);
        await saveGame(p.id, body.save);
        return json({ ok: true });
      }
      case "tick": {
        const p = await playerFromToken(token);
        return json(await tick(p.id, body));
      }
      case "party_create": {
        const p = await playerFromToken(token);
        return json({ party: await createParty(p.id, String(body.dungeon ?? "crypt")) });
      }
      case "party_join": {
        const p = await playerFromToken(token);
        return json({ party: await joinParty(p.id, String(body.code ?? "")) });
      }
      case "party_leave": {
        const p = await playerFromToken(token);
        return json({ party: await leaveParty(p.id) });
      }
      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof GameError) return json({ error: e.message }, e.status);
    console.error("game api", e);
    return json({ error: "Server error" }, 500);
  }
}
