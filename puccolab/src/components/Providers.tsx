"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { useNotifications } from "@/store/useNotifications";
import { SIDEBAR_COLLAPSED_KEY, SIDEBAR_DEFAULT, SIDEBAR_WIDTH_KEY } from "@/lib/sidebar";

async function loadProfile(userId: string) {
  const supabase = createClient();
  // is_admin não pode ser lido direto (a 0013 não dá grant de select na coluna): quem diz se a
  // pessoa é admin é a função is_admin(). Pedir a coluna fazia a busca inteira falhar.
  const [{ data }, admin] = await Promise.all([
    supabase.from("profiles").select("id, display_name, role, course, period, departments").eq("id", userId).single(),
    supabase.rpc("is_admin"),
  ]);
  return {
    id: userId,
    displayName: data?.display_name ?? "Anônimo",
    role: data?.role ?? null,
    course: data?.course ?? null,
    period: data?.period ?? null,
    departments: (data?.departments as string[] | null) ?? [],
    isAdmin: admin.data === true,
  };
}

/** Carrega os dados do Supabase depois que a página monta e acompanha login/logout. */
export default function Providers() {
  const setHydrated = useUI((s) => s.setHydrated);
  const menuOpen = useUI((s) => s.menuOpen);
  const publishOpen = useUI((s) => s.publish !== null);

  useEffect(() => {
    const supabase = createClient();
    const { load, setUser } = useStore.getState();
    let lastUserId: string | null | undefined;
    let firstAuth: () => void;
    const authReady = new Promise<void>((resolve) => (firstAuth = resolve));

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const userId = session?.user.id ?? null;
      if (userId === lastUserId) return; // ignora renovações de token
      // Troca de conta (entrar/sair) depois da carga inicial: o que cada um pode ver muda
      // (material em análise ou bloqueado só aparece para o autor), então recarrega a lista.
      // Sem isso, quem saía da conta continuava vendo os bloqueados que carregou logado.
      const switched = lastUserId !== undefined;
      lastUserId = userId;
      // Fora do callback: chamar o Supabase dentro dele trava o cliente de auth.
      setTimeout(async () => {
        useNotifications.getState().start(userId); // notificações da conta atual (ou nenhuma)
        await Promise.all([setUser(userId ? loadProfile(userId) : null, userId ?? undefined), switched ? load(true) : null]);
        firstAuth();
      }, 0);
    });
    // Largura e estado (minimizado ou não) do menu esquerdo, lembrados neste navegador.
    try {
      const width = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
      useUI.getState().loadSidebar(width || SIDEBAR_DEFAULT, localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
    } catch {
      // armazenamento bloqueado: usa o padrão
    }
    // A primeira página do feed (início ou página da disciplina) já sai junto com o resto.
    const subject = /^\/materias\/([^/]+)$/.exec(location.pathname)?.[1];
    if (location.pathname === "/" || subject) {
      useStore.getState().prefetchFeed({ kind: null, subject: subject ? decodeURIComponent(subject) : null, ids: null, query: "", sort: "hot" });
    }
    Promise.all([load(), authReady]).finally(setHydrated);

    return () => sub.subscription.unsubscribe();
  }, [setHydrated]);

  // Trava a rolagem da página com o menu mobile ou o overlay de publicação aberto.
  useEffect(() => {
    document.body.style.overflow = menuOpen || publishOpen ? "hidden" : "";
  }, [menuOpen, publishOpen]);

  return null;
}
