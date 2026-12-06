import { Suspense } from "react";
import { db } from "@/adapters/db/server";
import { signOut } from "./login/actions";

async function Account() {
  const { data } = await (await db()).auth.getClaims();
  return (
    <form action={signOut}>
      <button className="text-sm text-stone-500 hover:text-stone-900">Sign out {data?.claims.email}</button>
    </form>
  );
}

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 p-10">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">AI Ads Manager</h1>
        <Suspense>
          <Account />
        </Suspense>
      </header>
      <p className="text-stone-500">Store research and ad generation arrive in the next steps.</p>
    </main>
  );
}
