// Image-model bake-off: node --env-file=.env.local scripts/bakeoff.mjs <products.json> <outDir>
// Two inputs per product: a cut-out packshot on a blank 9:16 canvas, and a lifestyle photo to extend to 9:16.
// Measures latency and "drift" (mean abs pixel change inside the region the model must keep).
import { generateImage, generateText } from "ai";
import { gateway } from "@ai-sdk/gateway";
import sharp from "sharp";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";

const [feed, out] = process.argv.slice(2);
const W = 1080, H = 1920, BG = { r: 236, g: 236, b: 236 };
const HANDLES = ["lace-floral", "night-sky", "java-dots"];
const MODELS = [
  ["google/gemini-3.1-flash-image", "llm"],
  ["google/gemini-3-pro-image", "llm"],
  ["bfl/flux-kontext-pro", "image"],
  ["bytedance/seedream-5.5", "image"],
  ["openai/gpt-image-2", "image"],
];
const PROMPT = {
  packshot: "Professional 9:16 ad photo. Keep the phone case exactly as it is: same position, size, pattern and colors. Replace the plain grey background with a tasteful lifestyle scene (soft daylight, cozy surface) that suits the product. Leave the top fifth and bottom quarter calm and uncluttered. No text, no logos, no extra products.",
  lifestyle: "Extend this photo to fill the whole 9:16 frame: continue the scene naturally into the grey areas at the top and bottom. Do not change anything in the existing photo. Keep the extended areas calm and uncluttered. No text, no logos.",
};

const raw = readFileSync(feed, "utf8");
const products = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)).products;
const fetchImg = async (url) => Buffer.from(await (await fetch(url)).arrayBuffer());

async function isWhiteBg(buf) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => data.slice((y * info.width + x) * 3, (y * info.width + x) * 3 + 3);
  return [[2, 2], [info.width - 3, 2], [2, info.height - 3], [info.width - 3, info.height - 3]]
    .every(([x, y]) => [...px(x, y)].every((v) => v > 235));
}

// Flood-fill near-white from the borders -> transparent. Deterministic cut-out for white packshots.
async function cutout(buf) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info, alpha = new Uint8Array(w * h).fill(255), stack = [];
  const white = (i) => data[i * 3] > 228 && data[i * 3 + 1] > 228 && data[i * 3 + 2] > 228;
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const i = stack.pop();
    if (alpha[i] === 0 || !white(i)) continue;
    alpha[i] = 0;
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < w * (h - 1)) stack.push(i + w);
  }
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) { data.copy(rgba, i * 4, i * 3, i * 3 + 3); rgba[i * 4 + 3] = alpha[i]; }
  return sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).trim().png().toBuffer();
}

// Returns { canvas, keep } where keep is a full-size RGBA layer of the pixels the model must not change.
async function prepare(product) {
  const imgs = await Promise.all(product.images.slice(0, 12).map((i) => fetchImg(i.src)));
  const flags = await Promise.all(imgs.map(isWhiteBg));
  const base = sharp({ create: { width: W, height: H, channels: 4, background: { ...BG, alpha: 1 } } });
  const blank = sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });
  const res = {};
  const pack = imgs[flags.indexOf(true)];
  if (pack) {
    const cut = await sharp(await cutout(pack)).resize({ height: 980 }).toBuffer();
    const { width } = await sharp(cut).metadata();
    const pos = { input: cut, left: Math.round((W - width) / 2), top: 520 };
    res.packshot = {
      canvas: await base.clone().composite([pos]).png().toBuffer(),
      keep: await blank.clone().composite([pos]).png().toBuffer(),
    };
  }
  const life = imgs[flags.indexOf(false)];
  if (life) {
    const photo = await sharp(life).resize(W, 1440, { fit: "cover" }).ensureAlpha().toBuffer();
    const pos = { input: photo, left: 0, top: 240 };
    res.lifestyle = {
      canvas: await base.clone().composite([pos]).png().toBuffer(),
      keep: await blank.clone().composite([pos]).png().toBuffer(),
    };
  }
  return res;
}

async function run(id, kind, input, prompt) {
  if (kind === "llm") {
    const r = await generateText({
      model: gateway(id),
      providerOptions: { google: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "9:16" } } },
      messages: [{ role: "user", content: [{ type: "file", data: input, mediaType: "image/png" }, { type: "text", text: prompt }] }],
    });
    const f = r.files.find((x) => x.mediaType.startsWith("image/"));
    if (!f) throw new Error("no image returned");
    return Buffer.from(f.uint8Array);
  }
  const { image } = await generateImage({ model: gateway.imageModel(id), prompt: { images: [input], text: prompt }, aspectRatio: "9:16" });
  return Buffer.from(image.uint8Array);
}

// Mean absolute RGB difference (0-255) between output and original inside the keep region.
async function drift(output, keep) {
  const a = await sharp(output).removeAlpha().raw().toBuffer();
  const { data: k } = await sharp(keep).raw().toBuffer({ resolveWithObject: true });
  let sum = 0, n = 0;
  for (let i = 0; i < W * H; i++) {
    if (k[i * 4 + 3] < 250) continue;
    for (let c = 0; c < 3; c++) sum += Math.abs(a[i * 3 + c] - k[i * 4 + c]);
    n += 3;
  }
  return +(sum / n).toFixed(1);
}

mkdirSync(out, { recursive: true });
for (const [id] of MODELS) {
  const m = gateway.imageModel(id);
  console.log(id, "fileInputs:", await m.supportsFileInputs, "mask:", await m.supportsMaskInputs);
}
const results = [];
for (const handle of HANDLES) {
  const inputs = await prepare(products.find((p) => p.handle === handle));
  for (const [mode, { canvas, keep }] of Object.entries(inputs)) {
    writeFileSync(`${out}/${handle}.${mode}.input.png`, canvas);
    await Promise.all(MODELS.map(async ([id, kind]) => {
      const t = Date.now(), tag = `${handle}.${mode}.${id.split("/")[1]}`;
      try {
        const img = await sharp(await run(id, kind, canvas, PROMPT[mode])).resize(W, H, { fit: "fill" }).png().toBuffer();
        writeFileSync(`${out}/${tag}.raw.png`, img);
        writeFileSync(`${out}/${tag}.final.png`, await sharp(img).composite([{ input: keep }]).png().toBuffer());
        results.push({ handle, mode, model: id, ms: Date.now() - t, drift: await drift(img, keep) });
      } catch (e) {
        results.push({ handle, mode, model: id, ms: Date.now() - t, error: String(e.message).slice(0, 160) });
      }
      console.log(JSON.stringify(results.at(-1)));
    }));
  }
}
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2));
