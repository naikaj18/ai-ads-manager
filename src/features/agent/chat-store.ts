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
