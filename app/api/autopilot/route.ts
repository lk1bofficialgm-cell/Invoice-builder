import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { waitUntil } from "@vercel/functions";
import { authOptions } from "@/lib/auth";
import { startAutopilot, runAutopilot, autopilotView, setDaily } from "@/lib/brain/autopilot";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // the crew works in the background for up to ~4 minutes

// Live view for the page (polled every couple of seconds).
export async function GET(req: Request) {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  const since = new URL(req.url).searchParams.get("since") ?? undefined;
  return NextResponse.json(await autopilotView(since));
}

// Start a session: answers right away, the crew keeps working in the background.
export async function POST(req: Request) {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    const run = await startAutopilot(Number(body.minutes) || 3);
    waitUntil(runAutopilot(run.id));
    return NextResponse.json({ ok: true, id: run.id, endsAt: run.endsAt });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 409 });
  }
}

// Turn the daily session on or off.
export async function PATCH(req: Request) {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  const body = await req.json().catch(() => ({}));
  await setDaily(Boolean(body.daily));
  return NextResponse.json({ ok: true, daily: Boolean(body.daily) });
}
