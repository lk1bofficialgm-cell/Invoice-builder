import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { waitUntil } from "@vercel/functions";
import { startAutopilot, runAutopilot, dailyOn } from "@/lib/brain/autopilot";
import { snapshotAll } from "@/lib/brain/backup";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Vercel calls this once a day (see vercel.json) with "Authorization: Bearer <CRON_SECRET>".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want)) return new Response("Unauthorized", { status: 401 });
  await snapshotAll("daily"); // daily backup of every agent, even if autopilot is off
  if (!(await dailyOn())) return NextResponse.json({ ok: true, skipped: "daily autopilot is off" });
  try {
    const run = await startAutopilot(3);
    waitUntil(runAutopilot(run.id));
    return NextResponse.json({ ok: true, id: run.id });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
}
