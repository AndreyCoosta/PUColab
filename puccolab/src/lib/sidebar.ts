/** Medidas e chaves do localStorage do menu lateral esquerdo. */
export const SIDEBAR_DEFAULT = 240;
export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 360;
/** Largura do menu minimizado (só ícones). */
export const SIDEBAR_COLLAPSED = 64;
export const SIDEBAR_WIDTH_KEY = "puccolab-sidebar-largura";
export const SIDEBAR_COLLAPSED_KEY = "puccolab-sidebar-recolhida";

export const clampSidebar = (w: number) => Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(w)));

/**
 * O estado do menu mora no <html>: --sidebar-w (largura da coluna) e data-sidebar="collapsed".
 * Assim o script do <head> aplica o estado salvo antes da primeira pintura, sem o menu
 * nascer com a largura padrão e "saltar" depois, e o CSS esconde os textos quando minimizado.
 */
export function applySidebar(width: number, collapsed: boolean) {
  const html = document.documentElement;
  html.style.setProperty("--sidebar-w", `${collapsed ? SIDEBAR_COLLAPSED : width}px`);
  if (collapsed) html.dataset.sidebar = "collapsed";
  else delete html.dataset.sidebar;
}

/** Script do <head>: mesma regra de applySidebar, lendo o que ficou salvo neste navegador. */
export const SIDEBAR_BOOT_SCRIPT = `try{var w=Number(localStorage.getItem("${SIDEBAR_WIDTH_KEY}"))||${SIDEBAR_DEFAULT};w=Math.min(${SIDEBAR_MAX},Math.max(${SIDEBAR_MIN},Math.round(w)));var c=localStorage.getItem("${SIDEBAR_COLLAPSED_KEY}")==="1";var h=document.documentElement;h.style.setProperty("--sidebar-w",(c?${SIDEBAR_COLLAPSED}:w)+"px");if(c)h.dataset.sidebar="collapsed"}catch(e){}`;
