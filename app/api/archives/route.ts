import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { archivePage } from "@/lib/brain/archives";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  const u = new URL(req.url);
  const before = u.searchParams.get("before");
  return NextResponse.json(await archivePage({ before: before ? new Date(before) : undefined, q: u.searchParams.get("q") ?? undefined }));
}
