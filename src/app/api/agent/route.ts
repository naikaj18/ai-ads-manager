import { convertToModelMessages, createIdGenerator, createUIMessageStreamResponse, isStepCount, streamText, toUIMessageStream } from "ai";
import { db } from "@/adapters/db/server";
import { MODELS } from "@/adapters/llm";
import { closeAnsweredQuestions, saveChat } from "@/features/agent/chat-store";
import { describe, loadCampaign } from "@/features/agent/state";
import { agentTools, INSTRUCTIONS, PHASE_TOOLS, type AgentMessage } from "@/features/agent/tools";

// Generation started by a tool keeps running after the stream ends (after()), within this budget.
export const maxDuration = 300;
const HISTORY = 16;

export async function POST(req: Request) {
  const { id, messages } = (await req.json()) as { id: string; messages: AgentMessage[] };
  const supabase = await db();
  const campaign = await loadCampaign(supabase, id);
  if (!campaign) return new Response("Campaign not found", { status: 404 });

  const tools = agentTools(supabase, campaign);
  const history = closeAnsweredQuestions(messages).slice(-HISTORY);
  const modelMessages = await convertToModelMessages(history);
  const result = streamText({
    model: MODELS.smart,
    instructions: `${INSTRUCTIONS}\n\n${await describe(supabase, campaign)}`,
    // Claude needs a user turn first; the chat itself opens with the agent's kit checkpoint.
    messages: [{ role: "user", content: "Help me make ads for this brand." }, ...modelMessages],
    tools,
    activeTools: PHASE_TOOLS[campaign.phase],
    // A tool can move the phase mid-turn (e.g. generateAds), so each step re-reads it.
    prepareStep: async ({ stepNumber }) => {
      if (stepNumber === 0) return {};
      const current = await loadCampaign(supabase, id);
      return { activeTools: PHASE_TOOLS[current?.phase ?? campaign.phase] };
    },
    stopWhen: isStepCount(6),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: messages,
      generateMessageId: createIdGenerator({ prefix: "msg", size: 16 }),
      onEnd: ({ messages }) => saveChat(supabase, id, messages as AgentMessage[]),
    }),
  });
}
