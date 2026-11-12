/** Traduz as mensagens mais comuns do Supabase Auth (login e cadastro). */
export function authMessage(msg: string) {
  if (/invalid login credentials/i.test(msg)) return "E-mail ou senha incorretos.";
  if (/email not confirmed/i.test(msg)) return "Confirme seu e-mail antes de entrar (veja sua caixa de entrada).";
  if (/already registered/i.test(msg)) return "Já existe uma conta com esse e-mail.";
  if (/password/i.test(msg)) return "A senha precisa ter pelo menos 6 caracteres.";
  if (/rate limit/i.test(msg)) return "Muitas tentativas. Espere alguns minutos e tente de novo.";
  if (/database error saving new user/i.test(msg)) return "Não foi possível criar a conta. Confira os dados e tente de novo.";
  return msg;
}
