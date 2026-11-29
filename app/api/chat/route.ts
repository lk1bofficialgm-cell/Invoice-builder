import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { runAgent } from "@/lib/brain/run";

export const runtime = "nodejs";
export const maxDuration = 300;

// Streams one chat turn as newline-delimited JSON events.
export async function POST(req: Request) {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  const { agentId, conversationId, message } = (await req.json()) as {
    agentId: string;
    conversationId?: string | null;
    message: string;
  };
  if (!agentId || !message?.trim()) return new Response("Missing agentId or message", { status: 400 });

  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = (ev: unknown) => controller.enqueue(encoder.encode(JSON.stringify(ev) + "\n"));
      try {
        for await (const ev of runAgent({ agentId, conversationId, userText: message })) send(ev);
      } catch (e) {
        send({ type: "error", message: e instanceof Error ? e.message : String(e) });
        send({ type: "done" });
      }
      controller.close();
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" },
  });
}
