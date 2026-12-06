"use client";
import { useState, useTransition } from "react";
import type { Kit } from "@/core/kit";
import { confirmKit, type KitInput } from "@/features/studio/actions";

interface Props {
  campaignId: string;
  kit: Partial<Kit>;
  open: boolean;
  onDone: (summary: string) => void;
}

const TEXT_FIELDS = [
  ["name", "Brand name"],
  ["category", "What they sell"],
  ["valueProp", "Value proposition"],
  ["voice", "Voice"],
  ["audience", "Audience"],
] as const;

/** Pause #1: the marketer checks and edits the researched kit. Nothing is generated until they confirm. */
export function KitCard({ campaignId, kit, open, onDone }: Props) {
  const c = kit.colors?.value;
  const [draft, setDraft] = useState<KitInput>({
    name: kit.name?.value ?? "",
    category: kit.category?.value ?? "",
    valueProp: kit.valueProp?.value ?? "",
    voice: kit.voice?.value ?? "",
    audience: kit.audience?.value ?? "",
    logo: kit.logo?.value ?? "",
    colors: { primary: c?.primary ?? "#111111", background: c?.background ?? "#ffffff", text: c?.text ?? "#111111", secondary: c?.secondary ?? null, accent: c?.accent ?? null },
    brief: "",
    mode: "guided",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof KitInput>(key: K, value: KitInput[K]) => setDraft((d) => ({ ...d, [key]: value }));

  if (!open) return <p className="text-sm text-subtle">Brand kit reviewed.</p>;

  const submit = () =>
    start(async () => {
      try {
        onDone(await confirmKit(campaignId, draft));
      } catch {
        setError("Couldn't save. Check the fields and try again.");
      }
    });

  return (
    <div className="mt-2 space-y-4 rounded-2xl border border-line bg-card p-4 shadow-sm">
      <div className="flex items-center gap-3">
        {draft.logo ? (
          <img src={draft.logo} alt="" className="h-10 max-w-28 rounded-md border border-line bg-white object-contain p-1" />
        ) : (
          <span className="rounded-md border border-dashed border-line px-2 py-2 text-xs text-subtle">No logo</span>
        )}
        <input
          value={draft.logo}
          onChange={(e) => set("logo", e.target.value)}
          placeholder="Logo URL (optional)"
          className="min-w-0 flex-1 rounded-lg border border-line bg-paper px-3 py-2 text-sm"
        />
      </div>
      <div className="flex gap-4">
        {(["primary", "background", "text"] as const).map((k) => (
          <label key={k} className="flex items-center gap-2 text-xs capitalize text-subtle">
            <input
              type="color"
              value={draft.colors[k]}
              onChange={(e) => set("colors", { ...draft.colors, [k]: e.target.value })}
              className="size-7 cursor-pointer rounded-md border border-line"
            />
            {k}
          </label>
        ))}
      </div>
      {TEXT_FIELDS.map(([key, label]) => (
        <label key={key} className="block space-y-1">
          <span className="text-xs font-medium uppercase tracking-wide text-subtle">{label}</span>
          <textarea
            value={draft[key]}
            onChange={(e) => set(key, e.target.value)}
            rows={key === "name" ? 1 : 2}
            className="w-full resize-none rounded-lg border border-line bg-paper px-3 py-2 text-sm"
          />
        </label>
      ))}
      <label className="block space-y-1">
        <span className="text-xs font-medium uppercase tracking-wide text-signal">Focus for this campaign (optional)</span>
        <textarea
          value={draft.brief}
          onChange={(e) => set("brief", e.target.value)}
          rows={2}
          placeholder="e.g. holiday gifts under $50, or push the new watch bands"
          className="w-full resize-none rounded-lg border border-line bg-paper px-3 py-2 text-sm"
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={draft.mode === "auto"} onChange={(e) => set("mode", e.target.checked ? "auto" : "guided")} />
        Skip the concept check: pick ideas and generate right away
      </label>
      {error && <p className="text-sm text-red-800">{error}</p>}
      <button
        onClick={submit}
        disabled={pending || !draft.name.trim()}
        className="w-full rounded-full bg-ink px-4 py-2.5 text-sm font-medium text-paper transition hover:bg-ink/85 disabled:opacity-50"
      >
        {pending ? "Saving…" : "Looks right, continue"}
      </button>
    </div>
  );
}
