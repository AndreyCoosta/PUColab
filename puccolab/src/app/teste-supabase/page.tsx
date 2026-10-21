import { createClient } from "@/lib/supabase/server";

export default async function TesteSupabasePage() {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("subjects")
    .select("*")
    .order("code");

  if (error) {
    return <pre>Erro: {error.message}</pre>;
  }

  return (
    <pre>{JSON.stringify(data, null, 2)}</pre>
  );
}
