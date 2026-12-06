import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/adapters/db/server";
import type { Kit } from "@/core/kit";
import { ResearchForm } from "@/features/research/research-form";
import { StatusPill } from "@/features/research/status-pill";
import { AppHeader } from "./app-header";

async function Brands() {
  const { data } = await (await db()).from("brands").select("id, domain, status, kit").order("updated_at", { ascending: false });
  if (!data?.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-subtle">Your brands</h2>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
        {data.map((b) => (
          <li key={b.id}>
            <Link href={`/brands/${b.id}`} className="flex items-center justify-between px-5 py-4 hover:bg-paper">
              <span>
                <span className="font-medium">{(b.kit as Partial<Kit>).name?.value ?? b.domain}</span>
                <span className="ml-2 text-sm text-subtle">{b.domain}</span>
              </span>
              <StatusPill status={b.status} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Home() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto max-w-3xl space-y-14 px-6 pt-16 pb-24">
        <section className="space-y-6">
          <h1 className="font-display text-6xl leading-[0.95] tracking-tight sm:text-7xl">
            Paste a store.
            <br />
            <span className="text-subtle">Get ads made from its real products.</span>
          </h1>
          <ResearchForm />
        </section>
        <Suspense>
          <Brands />
        </Suspense>
      </main>
    </>
  );
}
