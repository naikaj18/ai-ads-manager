"use server";
import { lookup } from "node:dns/promises";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db } from "@/adapters/db/server";
import { parseStoreUrl } from "@/core/url";
import { research } from ".";

/** Creates (or reopens) the brand, then researches it after the response so a closed tab doesn't stop it. */
export async function startResearch(_: string | null, form: FormData) {
  const target = parseStoreUrl(String(form.get("url") ?? ""));
  if ("error" in target) return target.error;
  const found = await lookup(new URL(target.origin).hostname).catch(() => null);
  if (!found) return `Can't find ${target.domain}. Check the spelling.`;
  const supabase = await db();
  const { data: existing } = await supabase.from("brands").select("id, status").eq("domain", target.domain).maybeSingle();
  if (existing && existing.status !== "failed" && !form.get("force")) redirect(`/brands/${existing.id}`);
  const { data: brand, error } = await supabase
    .from("brands")
    .upsert({ domain: target.domain, url: target.origin, status: "researching", error: null }, { onConflict: "workspace_id,domain" })
    .select("id, domain, url, kit")
    .single();
  if (error) {
    console.error("brand upsert failed", error);
    return "Couldn't start research. Try again.";
  }
  after(() => research(supabase, brand));
  redirect(`/brands/${brand.id}`);
}

export async function retryResearch(form: FormData) {
  await startResearch(null, form);
}
