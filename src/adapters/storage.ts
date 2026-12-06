import "server-only";
import { admin } from "./db/admin";

/** Private bucket. The server writes with the secret key under the row's workspace folder; pages get signed URLs. */
const bucket = () => admin().storage.from("ads");
const TTL_S = 60 * 60;

export async function put(path: string, png: Buffer) {
  const { error } = await bucket().upload(path, png, { contentType: "image/png", upsert: true });
  if (error) throw new Error(`upload ${path}: ${error.message}`);
}

export async function get(path: string) {
  const { data, error } = await bucket().download(path);
  if (error) throw new Error(`download ${path}: ${error.message}`);
  return Buffer.from(await data.arrayBuffer());
}

/** Call only with paths read through the user's own (RLS) client, so nobody gets a URL to another workspace's files. */
export async function signedUrls(paths: string[], download = false) {
  if (!paths.length) return new Map<string, string>();
  const { data, error } = await bucket().createSignedUrls(paths, TTL_S, download ? { download: true } : undefined);
  if (error) throw new Error(`sign: ${error.message}`);
  return new Map(data.filter((d) => d.signedUrl).map((d) => [d.path!, d.signedUrl]));
}
