import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Envia uma mensagem da plataforma (só no servidor: usa a chave secreta).
 * Sem `userIds`, vai para todos os usuários; com a lista, só para eles. Quem desligou
 * as notificações da plataforma não recebe. Devolve quantas notificações foram criadas.
 * Ainda não há tela que chame isto: ela virá com as contas de admin.
 */
export async function sendPlatformNotification(title: string, body?: string | null, userIds?: string[]) {
  const { data, error } = await createAdminClient().rpc("send_platform_notification", {
    p_title: title,
    p_body: body ?? null,
    p_user_ids: userIds ?? null,
  });
  if (error) throw new Error(`Não foi possível enviar a notificação: ${error.message}`);
  return data as number;
}
