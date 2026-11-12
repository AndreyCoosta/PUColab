"use client";

import ComboField from "@/components/ComboField";

const pad = (n: number) => String(n).padStart(2, "0");
// De 15 em 15 minutos, como no Google Agenda.
const TIMES = Array.from({ length: 96 }, (_, i) => `${pad(Math.floor(i / 4))}:${pad((i % 4) * 15)}`).map((t) => ({ value: t, label: t }));

/**
 * Campo de hora no visual do site: lista de 15 em 15 minutos (abre na hora escolhida) e aceita
 * digitar qualquer hora ("9:10" vira "09:10" ao sair do campo).
 */
export default function TimeField({ label, value, onChange, className = "" }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <div
      className={className}
      onBlur={() => {
        const m = /^(\d{1,2}):?(\d{2})$/.exec(value.trim());
        if (m && Number(m[1]) < 24 && Number(m[2]) < 60) onChange(`${pad(Number(m[1]))}:${m[2]}`);
      }}
    >
      <ComboField label={label} value={value} onChange={onChange} options={TIMES} allowCustom filter={false} maxLength={5} />
    </div>
  );
}
