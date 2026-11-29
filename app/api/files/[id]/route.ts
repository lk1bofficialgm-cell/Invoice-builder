import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: { id: string } }) {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  const f = await prisma.projectFile.findUnique({ where: { id: params.id } });
  if (!f) return new Response("Not found", { status: 404 });
  const download = new URL(req.url).searchParams.has("download");
  const body = f.data ? new Uint8Array(f.data) : f.text ?? "";
  // HTML/SVG are served as plain text unless downloaded, so they can't run scripts in the app.
  const risky = /html|svg|javascript/.test(f.mime);
  return new Response(body, {
    headers: {
      "Content-Type": risky && !download ? "text/plain; charset=utf-8" : f.mime,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${encodeURIComponent(f.path.split("/").pop() ?? "file")}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
