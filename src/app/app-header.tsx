import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { db } from "@/adapters/db/server";
import { PloyMark } from "@/components/ploy";
import { signOut } from "./login/actions";

async function Account() {
  const { data } = await (await db()).auth.getClaims();
  if (!data)
    return (
      <Link href="/login" className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-black">
        Sign in
      </Link>
    );
  return (
    <div className="flex items-center gap-2 text-sm font-medium">
      <Link href="/campaigns" className="rounded-full bg-card px-4 py-2 hover:bg-white hover:shadow-sm">
        Your campaigns
      </Link>
      <Link href="/" className="rounded-full bg-ink px-4 py-2 text-white hover:bg-black">
        + New campaign
      </Link>
      <form action={signOut} className="ml-3 flex items-center gap-3 font-normal text-subtle">
        <span className="hidden lg:inline">{data.claims.email}</span>
        <button className="hover:text-ink">Sign out</button>
      </form>
    </div>
  );
}

export function Logo() {
  return (
    <Link href="/" aria-label="Ploy Ads" className="flex shrink-0 items-center gap-1.5">
      <PloyMark className="h-[22px] w-auto" />
      <span className="badge">Ads</span>
    </Link>
  );
}

/** `trail` names where you are, e.g. "Loopy Cases / Orange Shimmer". */
export function AppHeader({ trail }: { trail?: ReactNode }) {
  return (
    <header className="flex h-16 items-center justify-between gap-4 bg-paper px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-4 rounded-full bg-card py-2 pr-5 pl-4">
        <Logo />
        {trail && <span className="truncate text-sm text-subtle">{trail}</span>}
      </div>
      <Suspense>
        <Account />
      </Suspense>
    </header>
  );
}
