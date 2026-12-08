"use client";
import { createContext, use, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

const Running = createContext<[number, Dispatch<SetStateAction<number>>]>([0, () => {}]);

/**
 * One change to the brief at a time. A product choice takes up to half a minute (its photo, a new message), and until
 * it's saved everything else still sees the old product: "Generate 3 ads" made a jacket campaign's ads of a boot.
 */
export function BriefLock({ children }: { children: ReactNode }) {
  const running = useState(0);
  return <Running value={running}>{children}</Running>;
}

/** Marks this part's change as running while `pending`; true while another part's change runs. */
export function useLocked(pending: boolean) {
  const [n, setN] = use(Running);
  useEffect(() => {
    if (!pending) return;
    setN((x) => x + 1);
    return () => setN((x) => x - 1);
  }, [pending, setN]);
  return n - Number(pending) > 0;
}
