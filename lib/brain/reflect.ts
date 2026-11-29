import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { prisma } from "@/lib/prisma";
import { toBubbles, bubbleText } from "./display";

const Lessons = z.object({
  lessons: z.array(
    z.object({
      kind: z.enum(["fact", "lesson", "skill", "preference"]),
      content: z.string(),
    }),
  ),
});

/** Read a chat and turn what the agent should keep into memories. */
export async function reflect(conversationId: string) {
  const convo = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: { agent: { include: { memories: true } } },
  });
  if (!convo) throw new Error("Chat not found");

  const transcript = toBubbles(convo.messages)
    .map((b) => `${b.role === "user" ? "OWNER" : convo.agent.name.toUpperCase()}: ${bubbleText(b)}`)
    .join("\n\n");
  if (!transcript.trim()) return [];

  const known = convo.agent.memories.map((m) => `- ${m.content}`).join("\n") || "(none)";
  const client = new Anthropic();
  const res = await client.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "medium", format: zodOutputFormat(Lessons) },
    messages: [
      {
        role: "user",
        content: `You are helping train an AI agent named ${convo.agent.name} (role: ${convo.agent.role || "general"}).
Read this chat and pull out what the agent should remember for next time: corrections from the owner (kind "lesson"), owner preferences, useful facts, and skills it showed or was taught. Only include things that will still matter in future chats. Skip anything already known. Return an empty list if nothing is worth keeping.

Already known:
${known}

<chat>
${transcript}
</chat>`,
      },
    ],
  });

  const lessons = res.parsed_output?.lessons ?? [];
  if (lessons.length) {
    await prisma.memory.createMany({
      data: lessons.map((l) => ({ agentId: convo.agentId, kind: l.kind, content: l.content, source: "reflection" })),
    });
  }
  return lessons;
}
