/** Páginas em tela cheia: sem o topo e sem os menus laterais (ex.: a criação de conta). */
export function isBarePage(pathname: string) {
  return pathname === "/cadastro";
}

/** Páginas que abrem sem esperar o carregamento dos posts (não dependem deles para aparecer). */
export function isStandalonePage(pathname: string) {
  return pathname === "/login" || pathname === "/cadastro";
}
