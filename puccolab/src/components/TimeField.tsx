"use client";

import ComboField from "@/components/ComboField";

const pad = (n: number) => String(n).padStart(2, "0");
// De 15 em 15 minutos, como no Google Agenda.
const TIMES = Array.from({ length: 96 }, (_, i) => `${pad(Math.floor(i / 4))}:${pad((i % 4) * 15)}`).map((t) => ({ value: t, label: t }));

/** Enquanto digita: monta a hora só com os números ("1430" → "14:30", "930" → "9:30", "9:30" → "9:30"). */
function typing(raw: string) {
  const d = raw.replace(/\D/g, "").slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, d.length - 2)}:${d.slice(-2)}`;
}

/** Ao sair do campo: "9:5" → "09:05", "14" → "14:00"; hora inválida fica como está (o formulário avisa). */
function finish(value: string) {
  const m = /^(\d{1,2})(?::(\d{1,2}))?$/.exec(value.trim());
  if (!m) return value;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : value;
}

/**
 * Campo de hora no visual do site. Pelo mouse: lista de 15 em 15 minutos (abre na hora
 * escolhida). Pelo teclado: ao entrar no campo o texto fica selecionado, então é só digitar
 * ("1430", "9:30", "14"); setas e Enter também escolhem na lista.
 */
export default function TimeField({ label, value, onChange, className = "" }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <div
      className={className}
      onFocus={(e) => {
        const input = e.target;
        if (!(input instanceof HTMLInputElement)) return;
        input.select();
        // de novo depois do clique: ao soltar o botão o navegador desfaria a seleção
        setTimeout(() => input.select(), 0);
      }}
      onBlur={() => {
        const done = finish(value);
        if (done !== value) onChange(done);
      }}
    >
      <ComboField label={label} value={value} onChange={(v) => onChange(typing(v))} options={TIMES} allowCustom filter={false} maxLength={5} />
    </div>
  );
}
