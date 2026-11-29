import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { skillFiles, zip } from "@/lib/skills";

export const dynamic = "force-dynamic";

// Download a skill as a .zip (folder named after the skill) to upload to claude.ai.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  const k = await prisma.skill.findUnique({ where: { id: params.id } });
  if (!k) return new Response("Not found", { status: 404 });
  const files = Object.fromEntries(Object.entries(skillFiles(k)).map(([p, t]) => [`${k.name}/${p}`, t]));
  return new Response(new Uint8Array(zip(files)), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${k.name}.zip"`,
    },
  });
}
