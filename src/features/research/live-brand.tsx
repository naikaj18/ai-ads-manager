"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { browserDb } from "@/adapters/db/browser";

/** Re-renders the page whenever this brand's row changes (research progress). */
export function LiveBrand({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = browserDb();
    const channel = supabase
      .channel(`brand-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "brands", filter: `id=eq.${id}` }, () => router.refresh())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, router]);
  return null;
}
