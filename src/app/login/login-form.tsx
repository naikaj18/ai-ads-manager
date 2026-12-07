"use client";
import { useActionState } from "react";
import { authenticate } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [error, action, pending] = useActionState(authenticate, null);
  const field = "w-full rounded-full border border-line bg-card px-5 py-3 outline-none focus:border-ink";
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="next" value={next} />
      <input name="email" type="email" required placeholder="Email" autoComplete="email" className={field} />
      <input name="password" type="password" required minLength={8} placeholder="Password (8+ characters)" autoComplete="current-password" className={field} />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2 pt-2">
        <button name="mode" value="signin" disabled={pending} className="flex-1 rounded-full bg-ink py-3 text-paper hover:bg-black disabled:opacity-50">
          Sign in
        </button>
        <button name="mode" value="signup" disabled={pending} className="flex-1 rounded-full border border-line bg-card py-3 hover:border-ink disabled:opacity-50">
          Create account
        </button>
      </div>
    </form>
  );
}
