import "server-only";
import { unstable_rethrow } from "next/navigation";
import { explain, type Failed } from "@/core/errors";

/** Runs a server action and returns what went wrong instead of throwing: Next.js hides a thrown message in production. */
export async function guard<T>(work: () => Promise<T>): Promise<T | Failed> {
  try {
    return await work();
  } catch (e) {
    unstable_rethrow(e); // redirect() and notFound() throw on purpose
    console.error(e);
    return { error: explain(e) };
  }
}
