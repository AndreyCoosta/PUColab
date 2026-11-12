"use client";

import { Check } from "lucide-react";

/** Caixa de marcar no visual do site (no lugar da do navegador). */
export default function Checkbox({ checked, onChange, label, className = "" }: { checked: boolean; onChange: (v: boolean) => void; label: string; className?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`group flex w-fit items-center gap-2.5 rounded-lg text-[.9rem] ${className}`}
    >
      <span
        aria-hidden
        className={`flex size-[18px] shrink-0 items-center justify-center rounded-[6px] border-[1.5px] transition-colors ${
          checked ? "border-blue bg-blue text-white" : "border-stone-light group-hover:border-stone"
        }`}
      >
        {checked && <Check size={13} strokeWidth={3} />}
      </span>
      {label}
    </button>
  );
}
