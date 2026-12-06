"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { browserDb } from "@/adapters/db/browser";

const POLL_MS = 3000;

/** Re-renders the page when this brand's row changes. Falls back to polling if Realtime can't subscribe. */
export function LiveBrand({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = browserDb();
    let done = false;
    let poll: ReturnType<typeof setInterval> | undefined;
    const fallback = (reason: unknown) => {
      if (done || poll) return;
      console.error("Live updates unavailable, polling instead:", reason);
      poll = setInterval(() => router.refresh(), POLL_MS);
    };
    const channel = supabase
      .channel(`brand-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "brands", filter: `id=eq.${id}` }, () => router.refresh())
      // A rejected postgres_changes subscription arrives as a system message, not as a subscribe status.
      .on("system", {}, (msg: { status?: string; message?: string }) => msg.status === "error" && fallback(msg.message));
    // Join with the user's JWT: joining before the session loads subscribes as anon, which RLS can't see.
    supabase.realtime.setAuth().then(() =>
      channel.subscribe((status, err) => {
        if (done) return;
        // Refresh once on join: research may have finished between the server render and this subscription.
        if (status === "SUBSCRIBED") return router.refresh();
        fallback(err?.message ?? status);
      }),
    );
    return () => {
      done = true;
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [id, router]);
  return null;
}
