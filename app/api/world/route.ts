import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getWorld } from "@/lib/brain/world";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  return NextResponse.json(await getWorld());
}
