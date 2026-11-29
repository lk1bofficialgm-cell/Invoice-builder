import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { reflect } from "@/lib/brain/reflect";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  const { conversationId } = (await req.json()) as { conversationId: string };
  try {
    const lessons = await reflect(conversationId);
    return NextResponse.json({ lessons });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
