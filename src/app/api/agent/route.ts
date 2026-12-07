import { convertToModelMessages, createIdGenerator, createUIMessageStreamResponse, isStepCount, streamText, toUIMessageStream } from "ai";
import { db } from "@/adapters/db/server";
import { MODELS } from "@/adapters/llm";
import { explain } from "@/core/errors";
import { saveChat } from "@/features/agent/chat-store";
import { describe, loadCampaign } from "@/features/agent/state";
import { agentTools, INSTRUCTIONS, type AgentMessage } from "@/features/agent/tools";

// A new background started by a tool keeps painting after the stream ends (after()), within this budget.
export const maxDuration = 300;
const HISTORY = 16;

export async function POST(req: Request) {
  return answer(req).catch((e) => (console.error("agent failed", e), new Response(explain(e), { status: 500 })));
}

async function answer(req: Request) {
  const { id, messages } = (await req.json()) as { id: string; messages: AgentMessage[] };
  const supabase = await db();
  const campaign = await loadCampaign(supabase, id);
  if (!campaign) return new Response("Campaign not found", { status: 404 });

  // Claude needs the conversation to open with the marketer's turn.
  const recent = messages.slice(-HISTORY);
  const history = recent.slice(Math.max(0, recent.findIndex((m) => m.role === "user")));
  const result = streamText({
    model: MODELS.smart,
    instructions: `${INSTRUCTIONS}\n\n${await describe(supabase, campaign)}`,
    messages: await convertToModelMessages(history),
    tools: agentTools(supabase, campaign),
    stopWhen: isStepCount(5),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      // Stream and tool errors reach the marketer as what went wrong, not "An error occurred."
      onError: explain,
      originalMessages: messages,
      generateMessageId: createIdGenerator({ prefix: "msg", size: 16 }),
      onEnd: ({ messages }) => saveChat(supabase, id, messages as AgentMessage[]),
    }),
  });
}
