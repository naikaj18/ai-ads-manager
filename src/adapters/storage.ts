import "server-only";
import type { Db } from "./db/server";

/** Private bucket, used with the user's own session: Storage RLS limits each user to their workspace's folder. */
const bucket = (supabase: Db) => supabase.storage.from("ads");
const TTL_S = 60 * 60;

const RETRY_MS = 1500;

/** A .jpg path is stored as JPEG, anything else as PNG. */
export async function put(supabase: Db, path: string, image: Buffer) {
  const upload = () => bucket(supabase).upload(path, image, { contentType: path.endsWith(".jpg") ? "image/jpeg" : "image/png", upsert: true });
  // Storage drops some large uploads under load (EPIPE, "other side closed"): one retry after a pause.
  const { error } = await upload().then(async (r) => (r.error ? (await new Promise((ok) => setTimeout(ok, RETRY_MS)), upload()) : r));
  if (error) throw new Error(`upload ${path}: ${error.message}`);
}

export async function get(supabase: Db, path: string) {
  const { data, error } = await bucket(supabase).download(path);
  if (error) throw new Error(`download ${path}: ${error.message}`);
  return Buffer.from(await data.arrayBuffer());
}

export async function signedUrls(supabase: Db, paths: string[], download = false) {
  if (!paths.length) return new Map<string, string>();
  const { data, error } = await bucket(supabase).createSignedUrls(paths, TTL_S, download ? { download: true } : undefined);
  if (error) throw new Error(`sign: ${error.message}`);
  return new Map(data.filter((d) => d.signedUrl).map((d) => [d.path!, d.signedUrl]));
}
