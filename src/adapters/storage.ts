import "server-only";
import type { Db } from "./db/server";

/** Private bucket, used with the user's own session: Storage RLS limits each user to their workspace's folder. */
const bucket = (supabase: Db) => supabase.storage.from("ads");
const TTL_S = 60 * 60;

export async function put(supabase: Db, path: string, png: Buffer) {
  const upload = () => bucket(supabase).upload(path, png, { contentType: "image/png", upsert: true });
  // One retry: a dropped connection shouldn't fail a whole ad.
  const { error } = await upload().then((r) => (r.error ? upload() : r));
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
