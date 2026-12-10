"use client";
import { ArrowUpRight, Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { OptionPicker } from "@/components/option-picker";
import { failure, lost } from "@/core/errors";
import { same } from "@/core/same";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { backdropSvg } from "@/features/composer/backdrop";
import { BACKDROPS, CARDS, FRAMES, LOOKS, TONES, type Backdrop, type Card, type Format, type Look, type Tones } from "@/features/composer/layers";
import { refineAd, setApproved } from "./actions";
import { LayoutEditor } from "./layout-editor";
import { busy, nameOf, type AdView, type VersionView } from "./types";

const CHIPS = ["More premium", "Larger product", "More minimal", "Bolder colors"];

function Preview({ v, label }: { v: VersionView; label: string }) {
  return (
    <figure className="flex flex-col items-center gap-2">
      <div style={{ aspectRatio: `${FRAMES[v.format].w} / ${FRAMES[v.format].h}` }} className="w-full max-w-64 overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
        {v.url && <img src={v.url} alt={v.copy.headline} className="size-full object-cover" />}
      </div>
      <figcaption className="text-center text-sm">
        <span className="font-medium">Version {v.n}</span> <span className="text-subtle">· {label}</span>
        {v.approved && <span className="ml-2 text-ok">✓ Approved</span>}
      </figcaption>
    </figure>
  );
}

interface Props {
  ad: AdView;
  close: string;
  productPhoto: string | null;
}

/**
 * Refine one ad without leaving the studio. Typed copy applies exactly as written; chips and feedback go to the
 * agent, which revises the brief behind the ad. The last two versions sit side by side with what changed.
 */
export function RefineDrawer({ ad, close, productPhoto }: Props) {
  const router = useRouter();
  const [chips, setChips] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const ready = ad.versions.filter((v) => v.status === "ready");
  const latest = ready.at(-1);
  const previous = ready.at(-2);
  const working = busy(ad) || pending;
  const failed = ad.versions.at(-1)?.status === "failed";
  const [look, setLook] = useState<Look>(latest?.look ?? "scene");
  // Studio draws its backdrop in its own layout; other compositions fix theirs.
  const drawn = (look === "plain" && !latest?.composition) || latest?.composition === "studio";
  const backdropNow = latest?.backdrop ?? (latest?.composition ? "paper" : "studio");

  const submit = (form: FormData) => {
    if (!latest) return;
    const text = (k: string) => String(form.get(k) ?? "").trim();
    const feedback = [...chips, text("feedback")].filter(Boolean).join(". ");
    const copy = { headline: text("headline"), description: text("description"), cta: text("cta") };
    const changed = Object.fromEntries(Object.entries(copy).filter(([k, val]) => val && val !== latest.copy[k as keyof typeof copy]));
    const price = text("price") ? { now: text("price"), was: text("was") || null } : null;
    const repriced = !same(price, latest.price);
    const format = text("format") as Format;
    const relook = look !== latest.look;
    // Versions made before backdrops and prints show the first of each.
    const backdrop = text("backdrop") as Backdrop;
    const tones = text("tones") as Tones;
    const card = text("card") as Card;
    // A composition fixes its background and product: those pickers aren't shown. Another format makes it a regular ad.
    const fixed = !!latest.composition;
    const rebackdrop = drawn && backdrop !== backdropNow;
    const retone = drawn && tones !== (latest.tones ?? "brand");
    const recard = !fixed && latest.hasProduct && card !== (latest.card ?? "cutout");
    const reformat = format !== latest.format;
    const offer = text("offer");
    const reoffered = offer !== (latest.copy.offer ?? "");
    if (!feedback && !Object.keys(changed).length && !repriced && !relook && !rebackdrop && !retone && !recard && !reformat && !reoffered)
      return setError("Change the copy, price, offer, background or format, or write what to change.");
    start(async () => {
      const error = failure(await refineAd(ad.id, { feedback, copy: changed, ...(repriced && { price }), ...(relook && { look }), ...(rebackdrop && { backdrop }), ...(retone && { tones }), ...(recard && { card }), ...(reformat && { format }), ...(reoffered && { offer }) }).catch(lost));
      setError(error);
      if (!error) setChips([]);
    });
  };

  const approve = (v: VersionView) => start(async () => setError(failure(await setApproved(v.id, !v.approved).catch(lost))));
  const field = "w-full rounded-xl border border-line bg-paper px-3 py-2 outline-none focus:border-ink disabled:opacity-60";

  return (
    <Dialog open onOpenChange={(open) => !open && router.replace(close, { scroll: false })}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-6xl">
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <button onClick={() => router.replace(close, { scroll: false })} className="text-sm text-subtle hover:text-ink">
            ← Back to campaign
          </button>
          <DialogTitle className="text-base font-medium">{nameOf(ad).label}</DialogTitle>
          <span className="w-28" />
        </div>
        <DialogDescription className="sr-only">Refine this ad, compare versions and approve one.</DialogDescription>
        <div className="grid lg:grid-cols-[1.4fr_1fr]">
          <section className="space-y-6 border-line p-6 lg:border-r">
            {latest && editing ? (
              <LayoutEditor key={latest.id} adId={ad.id} variantId={latest.id} onClose={() => setEditing(false)} />
            ) : latest ? (
              <div className={`grid gap-6 ${previous ? "grid-cols-2" : "grid-cols-1"}`}>
                {previous && <Preview v={previous} label="Previous" />}
                <Preview v={latest} label={previous ? "Latest" : FRAMES[latest.format].label} />
              </div>
            ) : (
              <p className="py-24 text-center text-subtle">
                {failed ? `This ad couldn't be made: ${ad.versions.at(-1)!.error ?? "no reason was recorded"} Try again from the gallery.` : "The first version is still being created…"}
              </p>
            )}
            {latest && !editing && (
              <div className="flex justify-center">
                <button disabled={working} onClick={() => setEditing(true)} className="rounded-full border border-line px-4 py-2 text-sm hover:border-ink disabled:opacity-60">
                  Edit layout: move, resize, recolor
                </button>
              </div>
            )}
            {previous && latest && !editing && (
              <div className="flex justify-center gap-3">
                <button disabled={pending} onClick={() => approve(previous)} className="rounded-full border border-line px-4 py-2 text-sm hover:border-ink disabled:opacity-60">
                  {previous.approved ? "Unapprove" : `Use version ${previous.n}`}
                </button>
                <button disabled={pending} onClick={() => approve(latest)} className="rounded-full bg-ink px-4 py-2 text-sm text-paper hover:bg-ok disabled:opacity-60">
                  {latest.approved ? "Unapprove" : `✓ Approve version ${latest.n}`}
                </button>
              </div>
            )}
            {latest && latest.n > 1 && (
              <div className="rounded-2xl border border-line bg-paper p-5">
                <h3 className="text-xs font-medium uppercase tracking-[0.2em] text-subtle">What changed</h3>
                <ul className="mt-3 space-y-1.5">
                  {latest.changes.map((c) => (
                    <li key={c}>✓ {c}</li>
                  ))}
                </ul>
                {latest.feedback.length > 0 && <p className="mt-3 text-sm text-subtle">Based on your feedback: “{latest.feedback.join(" ")}”</p>}
              </div>
            )}
            {failed && latest && (
              <p className="text-sm text-red-700">
                Version {ad.versions.at(-1)!.n} couldn&apos;t be made: {ad.versions.at(-1)!.error ?? "no reason was recorded."} Generate the revision again.
              </p>
            )}
            {latest?.error && <p className="text-sm text-amber-800">Note on version {latest.n}: {latest.error}</p>}
            {latest?.issues.length ? <p className="text-sm text-subtle">Reviewer note: {latest.issues.join(" ")}</p> : null}
            <div className="flex items-center justify-between gap-4">
              {productPhoto && (
                <div className="flex items-center gap-3 text-sm text-subtle">
                  <img src={productPhoto} alt="" className="size-14 rounded-lg border border-line bg-white object-contain" />
                  Original product photo
                </div>
              )}
              {latest?.downloadUrl && (
                <a href={latest.downloadUrl} className="flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm hover:border-ink">
                  <Download className="size-4" aria-hidden /> Download
                </a>
              )}
            </div>
          </section>
          <form key={latest?.id} action={submit} className="space-y-5 p-6">
            <div>
              <h3 className="text-lg font-semibold">Refine this creative</h3>
              <p className="text-sm text-subtle">What would you change?</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {CHIPS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={chips.includes(c)}
                  disabled={working}
                  onClick={() => setChips(chips.includes(c) ? chips.filter((x) => x !== c) : [...chips, c])}
                  className={`rounded-full border px-3 py-1.5 text-sm disabled:opacity-60 ${chips.includes(c) ? "border-ink bg-ink text-paper" : "border-line hover:border-ink"}`}
                >
                  {c}
                </button>
              ))}
            </div>
            <label className="block space-y-1 text-sm">
              Headline
              <textarea name="headline" rows={2} defaultValue={latest?.copy.headline} disabled={working} className={field} />
            </label>
            {/* A poster shows no description. */}
            {latest?.composition !== "poster" && (
              <label className="block space-y-1 text-sm">
                Description
                <input name="description" defaultValue={latest?.copy.description} disabled={working} className={field} />
              </label>
            )}
            <label className="block space-y-1 text-sm">
              Call to action
              <input name="cta" defaultValue={latest?.copy.cta} disabled={working} className={field} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1 text-sm">
                Price
                <input name="price" defaultValue={latest?.price?.now} disabled={working} placeholder="Hidden" maxLength={16} className={field} />
              </label>
              <label className="block space-y-1 text-sm">
                Was <span className="text-subtle">(optional)</span>
                <input name="was" defaultValue={latest?.price?.was ?? ""} disabled={working} maxLength={16} className={field} />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              Offer <span className="text-subtle">(optional, shown in a badge)</span>
              <input name="offer" defaultValue={latest?.copy.offer ?? ""} disabled={working} maxLength={32} placeholder="e.g. 20% off with code JOY20" className={field} />
            </label>
            {!latest?.composition && (
              <div className="space-y-1 text-sm">
                Background
                <OptionPicker label="Background" options={LOOKS} name="look" defaultValue={latest?.look ?? "scene"} onChange={setLook} disabled={working} />
              </div>
            )}
            {latest?.hasProduct && !latest.composition && (
              <div className="space-y-1 text-sm">
                Product
                <OptionPicker label="Product" options={CARDS} name="card" defaultValue={latest.card ?? "cutout"} disabled={working} />
              </div>
            )}
            {drawn && latest && (
              <>
                <div className="space-y-1 text-sm">
                  Backdrop <span className="text-subtle">(drawn, no AI)</span>
                  <OptionPicker
                    label="Backdrop"
                    options={BACKDROPS}
                    name="backdrop"
                    defaultValue={backdropNow}
                    disabled={working}
                    preview={(b) => `data:image/svg+xml,${encodeURIComponent(backdropSvg({ ...latest.scheme, background: { ...latest.scheme.background, backdrop: b, canvas: b === "paper" ? latest.scheme.background.canvas : undefined } }))}`}
                  />
                </div>
                <div className="space-y-1 text-sm">
                  Backdrop colors
                  <OptionPicker label="Backdrop colors" options={TONES} name="tones" defaultValue={latest.tones ?? "brand"} disabled={working} />
                </div>
              </>
            )}
            <div className="space-y-1 text-sm">
              Format {latest?.composition && <span className="text-subtle">(another size becomes a regular ad of this look)</span>}
              <OptionPicker label="Format" options={FRAMES} name="format" defaultValue={latest?.format ?? "interstitial"} disabled={working} />
            </div>
            <label className="block space-y-1 text-sm">
              Additional feedback
              <textarea name="feedback" rows={3} disabled={working} placeholder="e.g. make the background more premium with softer lighting" className={field} />
            </label>
            {error && <p className="text-sm text-red-700">{error}</p>}
            <button disabled={working || !latest} className="flex w-full items-center justify-center gap-2 rounded-full bg-ink py-3 font-medium text-white hover:bg-black disabled:opacity-60">
              {working ? `Creating version ${(ad.versions.at(-1)?.n ?? 0) + (busy(ad) ? 0 : 1)}…` : "Generate revision"} <ArrowUpRight className="size-4" aria-hidden />
            </button>
            {latest && (
              <button type="button" disabled={pending} onClick={() => approve(latest)} className="w-full rounded-full border border-line py-3 hover:border-ink disabled:opacity-60">
                {latest.approved ? "Unapprove this version" : "✓ Approve this version"}
              </button>
            )}
            <p className="text-xs text-subtle">Copy, price, brand-color and product changes are ready in seconds. A new AI scene or format takes about 30.</p>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
