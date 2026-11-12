/**
 * Ícone de três barras, animado: a barra do meio encolhe ao passar o mouse (no botão com
 * `group`) e fica curta com `short`; com `open`, as barras viram um X. `animate` desliga a
 * animação antes de a página carregar o estado salvo, para o ícone não mudar sozinho ao abrir.
 */
export default function MenuIcon({ open = false, short = false, animate = true }: { open?: boolean; short?: boolean; animate?: boolean }) {
  const bar = `absolute left-0 h-[2px] rounded-full bg-current ${animate ? "transition-all duration-200 ease-out" : ""}`;
  const middle = open ? "w-5 scale-x-0 opacity-0" : short ? "w-3 group-hover:w-5" : "w-5 group-hover:w-3";
  return (
    <span aria-hidden className="relative block size-5">
      <span className={`${bar} w-5 ${open ? "top-[9px] rotate-45" : "top-[4px] rotate-0"}`} />
      <span className={`${bar} top-[9px] ${middle}`} />
      <span className={`${bar} w-5 ${open ? "top-[9px] -rotate-45" : "top-[14px] rotate-0"}`} />
    </span>
  );
}
