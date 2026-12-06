"use client";
import { useActionState } from "react";
import { authenticate } from "./actions";

export default function LoginPage() {
  const [error, action, pending] = useActionState(authenticate, null);
  return (
    <main className="grid min-h-dvh place-items-center bg-stone-100 p-6">
      <form action={action} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight">AI Ads Manager</h1>
        <p className="text-sm text-stone-500">Paste a store URL, get on-brand ads built from its real products.</p>
        <input name="email" type="email" required placeholder="Email" autoComplete="email"
          className="w-full rounded-lg border border-stone-300 px-3 py-2" />
        <input name="password" type="password" required minLength={8} placeholder="Password"
          autoComplete="current-password" className="w-full rounded-lg border border-stone-300 px-3 py-2" />
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button name="mode" value="signin" disabled={pending}
            className="flex-1 rounded-lg bg-stone-900 py-2 text-white disabled:opacity-50">Sign in</button>
          <button name="mode" value="signup" disabled={pending}
            className="flex-1 rounded-lg border border-stone-300 py-2 disabled:opacity-50">Create account</button>
        </div>
      </form>
    </main>
  );
}
