"use client";

import { useId, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "placeholder"> & { label: string };

/**
 * Campo com rótulo flutuante, no estilo do label-input do spell.sh: vazio, o rótulo fica
 * dentro da caixa; com foco ou preenchido, sobe para a borda, que se abre em volta dele.
 *
 * O recorte na borda é um <fieldset> com <legend> (o mesmo truque do contorno do Material):
 * a borda se abre de verdade, sem pintar fundo atrás do rótulo, então funciona em qualquer tema.
 * O placeholder vazio (" ") existe só para o CSS saber se o campo tem texto (:placeholder-shown).
 */
export default function LabelInput({ label, id, className = "", ...input }: Props) {
  const autoId = useId();
  const inputId = id ?? autoId;
  // Rótulo em cima: campo com foco ou com texto.
  const up = "peer-focus:top-0 peer-[:not(:placeholder-shown)]:top-0";

  return (
    <div className={`relative ${className}`}>
      <input
        {...input}
        id={inputId}
        placeholder=" "
        // o foco aparece na borda (fieldset abaixo), não no contorno padrão do site
        style={{ outline: "none" }}
        className="peer block h-12 w-full rounded-xl bg-transparent px-3.5 text-[.95rem] text-ink outline-none"
      />
      <label
        htmlFor={inputId}
        className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[.95rem] text-stone transition-all duration-150 ${up} peer-focus:text-[.75rem] peer-focus:text-blue-deep peer-[:not(:placeholder-shown)]:text-[.75rem]`}
      >
        {label}
      </label>
      <fieldset
        aria-hidden
        className="pointer-events-none absolute inset-0 -top-[7px] m-0 rounded-xl border border-rule px-2.5 transition-colors peer-hover:border-stone-light peer-focus:border-[1.5px] peer-focus:border-blue peer-focus:[&>legend]:max-w-full peer-focus:[&>legend]:px-1 peer-[:not(:placeholder-shown)]:[&>legend]:max-w-full peer-[:not(:placeholder-shown)]:[&>legend]:px-1"
      >
        {/* Invisível: só reserva o espaço do recorte na borda, do tamanho do rótulo pequeno. */}
        <legend className="invisible h-[11px] max-w-[0.01px] overflow-hidden whitespace-nowrap px-0 text-[.75rem] transition-[max-width] duration-150">
          {label}
        </legend>
      </fieldset>
    </div>
  );
}
