"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { track } from "@/adapters/db/events";
import { db } from "@/adapters/db/server";
import { kickoff, saveChat } from "@/features/agent/chat-store";
import { loadCampaign } from "@/features/agent/state";
import { Concept, discardConcepts } from "@/features/creative/concepts";
import { editKit } from "@/features/research/kit-edit";
import { editCopy, generate, regenerate, retry } from "./generate";

const id = z.string().uuid();
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

export async function createCampaign(form: FormData) {
  const brandId = id.parse(form.get("brandId"));
  const supabase = await db();
  const { data: brand } = await supabase.from("brands").select("domain, status").eq("id", brandId).single();
  if (brand?.status !== "ready") throw new Error("Research has to finish first.");
  const { count } = await supabase.from("products").select("id", { count: "exact", head: true }).eq("brand_id", brandId);
  const name = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const { data: campaign, error } = await supabase.from("campaigns").insert({ brand_id: brandId, name: `${brand.domain} · ${name}` }).select("id").single();
  if (error) throw new Error(error.message);
  await saveChat(supabase, campaign.id, [kickoff(campaign.id, brand.domain, count ?? 0)]);
  await track(supabase, "campaign_created", { campaignId: campaign.id, brandId });
  redirect(`/campaigns/${campaign.id}`);
}

const KitInput = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().max(200),
  valueProp: z.string().trim().max(400),
  voice: z.string().trim().max(400),
  audience: z.string().trim().max(400),
  logo: z.union([z.url().max(500), z.literal("")]),
  colors: z.object({ primary: hex, background: hex, text: hex, secondary: hex.nullable(), accent: hex.nullable() }),
  brief: z.string().trim().max(600),
  mode: z.enum(["guided", "auto"]),
});
export type KitInput = z.infer<typeof KitInput>;

/** The brand-kit checkpoint. Only this moves a campaign past setup, so no ad can be made from an unconfirmed kit. */
export async function confirmKit(campaignId: string, input: KitInput) {
  const { brief, mode, logo, ...kit } = KitInput.parse(input);
  const supabase = await db();
  const campaign = await loadCampaign(supabase, id.parse(campaignId));
  if (!campaign) throw new Error("Campaign not found.");
  const edited = await editKit(supabase, campaign.brand_id, { ...kit, logo: logo || undefined });
  await supabase
    .from("campaigns")
    .update({ brief: brief || null, mode, ...(campaign.phase === "setup" && { phase: "concepts" }) })
    .eq("id", campaign.id);
  await track(supabase, "kit_confirmed", { campaignId, edited, mode, hasBrief: !!brief });
  return [
    "Brand kit confirmed.",
    edited.length ? `The marketer changed: ${edited.join(", ")}.` : "No changes.",
    brief ? `Campaign focus: ${brief}` : "No specific focus given.",
    mode === "auto" ? "Auto mode: pick and generate without asking." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The concept checkpoint: the marketer picks which ideas become ads. */
export async function generateSelected(campaignId: string, adIds: string[]) {
  const supabase = await db();
  const started = await generate(supabase, id.parse(campaignId), z.array(id).min(1).max(8).parse(adIds));
  refresh();
  return `The marketer picked ${started.length} concept(s); generation started for ads ${started.map((s) => s.adId).join(", ")}.`;
}

export async function updateConcept(adId: string, patch: { headline: string; cta: string }) {
  const supabase = await db();
  const { data } = await supabase.from("ads").select("concept").eq("id", id.parse(adId)).single();
  const concept = Concept.parse({ ...(data?.concept as object), ...patch });
  await supabase.from("ads").update({ concept }).eq("id", adId);
  refresh();
}

const Copy = z.object({ headline: z.string().trim().min(3).max(48).optional(), cta: z.string().trim().min(2).max(22).optional() });

export async function editAdCopy(adId: string, copy: z.infer<typeof Copy>) {
  await editCopy(await db(), id.parse(adId), Copy.parse(copy));
  refresh();
}

export async function regenerateWithFeedback(adId: string, feedback: string) {
  const supabase = await db();
  const { data: ad } = await supabase.from("ads").select("campaign_id").eq("id", id.parse(adId)).single();
  const campaign = ad && (await loadCampaign(supabase, ad.campaign_id));
  await regenerate(supabase, adId, z.string().trim().min(3).max(500).parse(feedback), campaign?.kit.voice?.value ?? null);
  refresh();
}

export async function setApproved(variantId: string, approved: boolean) {
  const supabase = await db();
  await supabase.from("variants").update({ approved_at: approved ? new Date().toISOString() : null }).eq("id", id.parse(variantId));
  await track(supabase, approved ? "approved" : "unapproved", { variantId });
  refresh();
}

export async function retryAd(adId: string) {
  await retry(await db(), id.parse(adId));
  refresh();
}

export async function discardConcept(adId: string) {
  const supabase = await db();
  const { data } = await supabase.from("ads").select("campaign_id").eq("id", id.parse(adId)).single();
  if (data) await discardConcepts(supabase, data.campaign_id, [adId]);
  refresh();
}
