"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { browserDb } from "@/adapters/db/browser";

const POLL_MS = 3000;

/** Re-renders the page when matching rows change (RLS limits it to the user's rows). Falls back to polling if Realtime can't subscribe. */
export function LiveRefresh({ table, filter }: { table: "brands" | "variants"; filter?: string }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = browserDb();
    let done = false;
    let poll: ReturnType<typeof setInterval> | undefined;
    const fallback = (reason: unknown) => {
      if (done || poll) return;
      console.warn("Live updates unavailable, polling instead:", reason);
      poll = setInterval(() => router.refresh(), POLL_MS);
    };
    const channel = supabase
      // Its own topic per mount: React mounts twice in dev, and a shared topic hands the second mount a channel being closed.
      .channel(`${table}:${filter ?? "all"}:${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table, filter }, () => router.refresh())
      // A rejected postgres_changes subscription arrives as a system message, not as a subscribe status.
      .on("system", {}, (msg: { status?: string; message?: string }) => msg.status === "error" && fallback(msg.message));
    // Join with the user's JWT: joining before the session loads subscribes as anon, which RLS can't see.
    supabase.realtime.setAuth().then(() =>
      channel.subscribe((status, err) => {
        if (done) return;
        // Refresh once on join: the work may have finished between the server render and this subscription.
        if (status === "SUBSCRIBED") return router.refresh();
        fallback(err?.message ?? status);
      }),
    );
    return () => {
      done = true;
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [table, filter, router]);
  return null;
}
