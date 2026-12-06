import "server-only";
import type { Db } from "@/adapters/db/server";
import type { Json } from "@/adapters/db/types";
import type { AgentMessage } from "./tools";

export async function loadChat(supabase: Db, campaignId: string) {
  const { data } = await supabase.from("messages").select("message").eq("campaign_id", campaignId).order("position");
  return (data ?? []).map((row) => row.message as unknown as AgentMessage);
}

export async function saveChat(supabase: Db, campaignId: string, messages: AgentMessage[]) {
  const rows = messages.map((m, position) => ({ id: m.id, campaign_id: campaignId, position, message: m as unknown as NonNullable<Json> }));
  const { error } = await supabase.from("messages").upsert(rows, { onConflict: "id" });
  if (error) console.error("chat not saved", campaignId, error.message);
}

/** The first message is the brand-kit checkpoint, written by code: research is done, so the pause needs no model call. */
export function kickoff(campaignId: string, domain: string, products: number): AgentMessage {
  return {
    id: `kickoff-${campaignId}`,
    role: "assistant",
    parts: [
      {
        type: "text",
        text: `I read ${domain} and found ${products} products. Check the brand kit, fix anything that's off, and tell me what this campaign should focus on.`,
      },
      {
        type: "tool-askUser",
        toolCallId: `ask-kit-${campaignId}`,
        state: "input-available",
        input: { kind: "confirmKit", message: "Is this brand kit right?" },
      },
    ],
  };
}

/** A question the marketer answered by typing instead of using its card is closed, so the model sees a complete exchange. */
export const closeAnsweredQuestions = (messages: AgentMessage[]): AgentMessage[] =>
  messages.map((m) => ({
    ...m,
    parts: m.parts.map((p) =>
      p.type === "tool-askUser" && p.state === "input-available"
        ? { ...p, state: "output-available" as const, output: "The marketer answered in the chat instead of the card." }
        : p,
    ),
  })) as AgentMessage[];
