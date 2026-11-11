/** Medidas e chaves do localStorage do menu lateral esquerdo. */
export const SIDEBAR_DEFAULT = 240;
export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 360;
/** Largura do menu minimizado (só ícones). */
export const SIDEBAR_COLLAPSED = 64;
export const SIDEBAR_WIDTH_KEY = "puccolab-sidebar-largura";
export const SIDEBAR_COLLAPSED_KEY = "puccolab-sidebar-recolhida";

export const clampSidebar = (w: number) => Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(w)));
