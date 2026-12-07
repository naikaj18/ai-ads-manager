"use server";
import { lookup } from "node:dns/promises";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db } from "@/adapters/db/server";
import { guard } from "@/adapters/guard";
import { parseStoreUrl } from "@/core/url";
import { research } from ".";

/**
 * The only required input is a URL. Visitors browse without an account; creating ads asks them to sign in first and
 * brings them back with the URL filled in. Research runs after the response, so a closed tab doesn't stop it.
 */
export async function startResearch(_: string | null, form: FormData) {
  const r = await guard(() => start(form));
  return typeof r === "object" && r ? r.error : r;
}

async function start(form: FormData) {
  const url = String(form.get("url") ?? "");
  const target = parseStoreUrl(url);
  if ("error" in target) return target.error;
  const supabase = await db();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims) redirect(`/login?next=${encodeURIComponent(`/?url=${target.domain}`)}`);
  const found = await lookup(new URL(target.origin).hostname).catch(() => null);
  if (!found) return `Can't find ${target.domain}. Check the spelling.`;
  const { data: existing } = await supabase.from("brands").select("id, status").eq("domain", target.domain).maybeSingle();
  if (existing && existing.status !== "failed" && !form.get("force")) redirect(`/discover/${existing.id}`);
  const { data: brand, error } = await supabase
    .from("brands")
    .upsert({ domain: target.domain, url: target.origin, status: "researching", error: null, progress: [] }, { onConflict: "workspace_id,domain" })
    .select("id, domain, url, kit")
    .single();
  if (error) throw new Error(`Couldn't start research: ${error.message}`);
  after(() => research(supabase, brand));
  redirect(`/discover/${brand.id}`);
}
