import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// Newest thoughts (or only ones after `after`), for the live feed.
export async function GET(req: Request, { params }: { params: { id: string } }) {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  const after = new URL(req.url).searchParams.get("after");
  const rows = await prisma.thought.findMany({
    where: { agentId: params.id, ...(after ? { createdAt: { gt: new Date(after) } } : {}) },
    orderBy: { createdAt: "desc" },
    take: after ? 100 : 60,
  });
  const agent = await prisma.agent.findUnique({ where: { id: params.id }, select: { status: true, statusDetail: true, statusAt: true } });
  return NextResponse.json({ thoughts: rows.map((t) => ({ id: t.id, kind: t.kind, text: t.text, at: t.createdAt.toISOString() })), agent });
}
