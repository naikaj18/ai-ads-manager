import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/adapters/db/server";
import { signOut } from "./login/actions";

async function Account() {
  const { data } = await (await db()).auth.getClaims();
  return (
    <form action={signOut} className="flex items-center gap-3 text-sm text-subtle">
      <span className="hidden sm:inline">{data?.claims.email}</span>
      <button className="rounded-full border border-line px-3 py-1 hover:border-ink hover:text-ink">Sign out</button>
    </form>
  );
}

export function AppHeader() {
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
      <Link href="/" className="font-display text-2xl">
        Ads<span className="text-signal">.</span>
      </Link>
      <Suspense>
        <Account />
      </Suspense>
    </header>
  );
}
