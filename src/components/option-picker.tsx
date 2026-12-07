"use client";
import { useState } from "react";

interface Props<T extends string> {
  label: string;
  options: Record<T, { label: string; hint: string }>;
  /** Set inside a form: the choice is submitted under this name. */
  name?: string;
  defaultValue: T;
  onChange?: (value: T) => void;
  disabled?: boolean;
}

/** One choice among a few labeled options: the ad's background or its format. */
export function OptionPicker<T extends string>({ label, options, name, defaultValue, onChange, disabled }: Props<T>) {
  const [value, setValue] = useState(defaultValue);
  const keys = Object.keys(options) as T[];
  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-2 ${keys.length > 3 ? "grid-cols-2" : "grid-cols-3"}`}>
      {name && <input type="hidden" name={name} value={value} />}
      {keys.map((key) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          disabled={disabled}
          onClick={() => {
            setValue(key);
            onChange?.(key);
          }}
          className={`rounded-xl border px-3 py-2 text-left transition disabled:opacity-60 ${value === key ? "border-ink bg-ink text-paper" : "border-line bg-card hover:border-ink"}`}
        >
          <span className="block text-sm font-medium">{options[key].label}</span>
          <span className={`block text-xs ${value === key ? "text-paper/70" : "text-subtle"}`}>{options[key].hint}</span>
        </button>
      ))}
    </div>
  );
}
