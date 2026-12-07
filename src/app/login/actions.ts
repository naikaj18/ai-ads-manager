"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/adapters/db/server";
import { guard } from "@/adapters/guard";

const Credentials = z.object({ email: z.email(), password: z.string().min(8) });
/** Only a path on this site: never an open redirect. */
const safeNext = (v: FormDataEntryValue | null) => (typeof v === "string" && v.startsWith("/") && !v.startsWith("//") ? v : "/");

export async function authenticate(_: string | null, form: FormData) {
  const r = await guard(() => signIn(form));
  return typeof r === "object" && r ? r.error : r;
}

async function signIn(form: FormData) {
  const parsed = Credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return "Enter a valid email and a password of at least 8 characters.";
  const supabase = await db();
  if (form.get("mode") === "signup") {
    const { data, error } = await supabase.auth.signUp(parsed.data);
    if (error) return error.message;
    if (!data.session) return "Check your email to confirm your account, then sign in.";
  } else {
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error) return error.message;
  }
  redirect(safeNext(form.get("next")));
}

export async function signOut() {
  await (await db()).auth.signOut();
  redirect("/");
}
