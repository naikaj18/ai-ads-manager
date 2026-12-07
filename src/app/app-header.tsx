import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { db } from "@/adapters/db/server";
import { signOut } from "./login/actions";

async function Account() {
  const { data } = await (await db()).auth.getClaims();
  if (!data)
    return (
      <Link href="/login" className="rounded-full border border-line px-4 py-1.5 text-sm hover:border-ink">
        Sign in
      </Link>
    );
  return (
    <div className="flex items-center gap-5 text-sm">
      <Link href="/campaigns" className="text-subtle hover:text-ink">
        Your campaigns
      </Link>
      <Link href="/" className="rounded-full bg-ink px-4 py-1.5 text-paper hover:bg-signal">
        + New campaign
      </Link>
      <form action={signOut} className="flex items-center gap-3 text-subtle">
        <span className="hidden lg:inline">{data.claims.email}</span>
        <button className="hover:text-ink">Sign out</button>
      </form>
    </div>
  );
}

export function Logo() {
  return (
    <Link href="/" className="text-lg font-semibold tracking-tight">
      ploy<span className="text-signal">.</span> <span className="font-normal text-subtle">studio</span>
    </Link>
  );
}

/** `trail` names where you are, e.g. "Loopy Cases / Orange Shimmer". */
export function AppHeader({ trail }: { trail?: ReactNode }) {
  return (
    <header className="flex h-16 items-center justify-between border-b border-line bg-paper/80 px-6 backdrop-blur">
      <div className="flex min-w-0 items-center gap-4">
        <Logo />
        {trail && <span className="truncate text-sm text-subtle">{trail}</span>}
      </div>
      <Suspense>
        <Account />
      </Suspense>
    </header>
  );
}
