"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/adapters/db/server";

const Credentials = z.object({ email: z.email(), password: z.string().min(8) });

export async function authenticate(_: string | null, form: FormData) {
  const parsed = Credentials.safeParse(Object.fromEntries(form));
  if (!parsed.success) return "Enter a valid email and a password of at least 8 characters.";
  const supabase = await db();
  const { error } =
    form.get("mode") === "signup"
      ? await supabase.auth.signUp(parsed.data)
      : await supabase.auth.signInWithPassword(parsed.data);
  if (error) return error.message;
  redirect("/");
}

export async function signOut() {
  await (await db()).auth.signOut();
  redirect("/login");
}
