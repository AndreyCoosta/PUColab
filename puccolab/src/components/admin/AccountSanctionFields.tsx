"use client";

import { useState } from "react";
import { SUSPENSION_PRESETS, suspensionEnd, formatDateTime, type SanctionKind } from "@/lib/account";

/** O que fazer com a conta do autor ao punir um conteúdo. */
export type SanctionChoice =
  | { kind: "none" }
  | { kind: "suspension"; days: number | "custom"; until: string }
  | { kind: "ban" };

/** "2026-11-14T15:30" no fuso do navegador, para o <input type="datetime-local">. */
function toLocalInput(ms: number) {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function initialChoice(kind: SanctionChoice["kind"] = "none"): SanctionChoice {
  if (kind === "suspension") return { kind, days: 1, until: toLocalInput(Date.now() + 86_400_000) };
  return { kind } as SanctionChoice;
}

/** Fim da suspensão (ISO) ou null se o prazo personalizado é inválido. */
export function choiceEndsAt(c: SanctionChoice): string | null {
  if (c.kind !== "suspension") return null;
  if (c.days !== "custom") return suspensionEnd(c.days);
  const ms = new Date(c.until).getTime();
  return Number.isFinite(ms) && ms > Date.now() + 60_000 ? new Date(ms).toISOString() : null;
}

export function choiceValid(c: SanctionChoice) {
  return c.kind !== "suspension" || choiceEndsAt(c) !== null;
}

const RESTRICTION_TEXT: Record<SanctionKind, string> = { suspension: "já está suspensa", ban: "já está banida" };

/**
 * Escolha da punição da conta: nada, suspender por prazo (1, 3, 7, 30 dias ou personalizado) ou banir.
 * `allowNone`: mostra a opção "Nada" (no caso de denúncia; no material malicioso a punição é o objetivo).
 */
export default function AccountSanctionFields({
  value,
  onChange,
  authorName,
  restriction,
  allowNone = true,
}: {
  value: SanctionChoice;
  onChange: (v: SanctionChoice) => void;
  authorName: string | null;
  restriction: SanctionKind | null;
  allowNone?: boolean;
}) {
  const options: { kind: SanctionChoice["kind"]; label: string; hint: string }[] = [
    ...(allowNone ? [{ kind: "none" as const, label: "Nada", hint: "Só o conteúdo é punido" }] : []),
    { kind: "suspension", label: "Suspender a conta", hint: "Por um prazo, só pode votar" },
    { kind: "ban", label: "Banir a conta", hint: "Só pode ver e baixar; pode apelar" },
  ];
  const [minInput] = useState(() => toLocalInput(Date.now() + 5 * 60_000));
  const endsAt = choiceEndsAt(value);

  return (
    <fieldset className="mt-1 flex flex-col gap-1.5">
      <legend className="mb-1 text-[.82rem] font-medium text-stone">
        Conta de {authorName ?? "quem publicou"}
      </legend>
      {restriction && (
        <p className="mb-1 text-[.78rem] text-gold-deep">Esta conta {RESTRICTION_TEXT[restriction]}. Uma nova punição substitui a atual.</p>
      )}
      <div className="grid gap-1.5 sm:grid-cols-3">
        {options.map((o) => (
          <label
            key={o.kind}
            className={`flex cursor-pointer flex-col rounded-lg border px-3 py-2 text-[.86rem] text-ink ${
              value.kind === o.kind ? (o.kind === "ban" ? "border-red bg-red-mist" : o.kind === "suspension" ? "border-gold bg-gold-mist" : "border-blue bg-blue-mist") : "border-rule"
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              <input
                type="radio"
                name="account-sanction"
                checked={value.kind === o.kind}
                onChange={() => onChange(value.kind === "suspension" && o.kind === "suspension" ? value : initialChoice(o.kind))}
              />
              {o.label}
            </span>
            <span className="text-[.74rem] text-stone">{o.hint}</span>
          </label>
        ))}
      </div>

      {value.kind === "suspension" && (
        <div className="mt-1 rounded-lg border border-rule p-2.5">
          <p className="mb-1.5 text-[.78rem] font-medium text-stone">Por quanto tempo?</p>
          <div className="flex flex-wrap gap-1.5">
            {[...SUSPENSION_PRESETS, "custom" as const].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={value.days === d}
                onClick={() => onChange({ ...value, days: d })}
                className={`rounded-full px-3 py-1 text-[.82rem] font-medium ${value.days === d ? "bg-ink text-paper" : "bg-chip text-stone hover:text-ink"}`}
              >
                {d === "custom" ? "Personalizado" : `${d} ${d === 1 ? "dia" : "dias"}`}
              </button>
            ))}
          </div>
          {value.days === "custom" && (
            <label className="mt-2 flex flex-col gap-1 text-[.78rem] font-medium text-stone">
              Até
              <input
                type="datetime-local"
                value={value.until}
                min={minInput}
                onChange={(e) => onChange({ ...value, until: e.target.value })}
                className="field"
              />
            </label>
          )}
          <p className="mt-1.5 text-[.76rem] text-stone">
            {endsAt ? `Termina em ${formatDateTime(endsAt)}.` : "Escolha uma data no futuro."}
          </p>
        </div>
      )}
    </fieldset>
  );
}
