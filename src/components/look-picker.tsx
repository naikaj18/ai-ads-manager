"use client";
import { useState } from "react";
import { LOOKS, type Look } from "@/features/composer/layers";

const HINTS: Record<Look, string> = { scene: "Painted around your product", plain: "Clean, no AI", photo: "The store's own photo" };

interface Props {
  /** Set inside a form: the choice is submitted under this name. */
  name?: string;
  defaultValue?: Look;
  onChange?: (look: Look) => void;
  disabled?: boolean;
}

/** The ad's background: an AI scene, the brand's color, or the store's original photo. */
export function LookPicker({ name, defaultValue = "scene", onChange, disabled }: Props) {
  const [value, setValue] = useState(defaultValue);
  return (
    <div role="radiogroup" aria-label="Background" className="grid grid-cols-3 gap-2">
      {name && <input type="hidden" name={name} value={value} />}
      {(Object.keys(LOOKS) as Look[]).map((look) => (
        <button
          key={look}
          type="button"
          role="radio"
          aria-checked={value === look}
          disabled={disabled}
          onClick={() => {
            setValue(look);
            onChange?.(look);
          }}
          className={`rounded-xl border px-3 py-2 text-left transition disabled:opacity-60 ${value === look ? "border-ink bg-ink text-paper" : "border-line bg-card hover:border-ink"}`}
        >
          <span className="block text-sm font-medium">{LOOKS[look]}</span>
          <span className={`block text-xs ${value === look ? "text-paper/70" : "text-subtle"}`}>{HINTS[look]}</span>
        </button>
      ))}
    </div>
  );
}
