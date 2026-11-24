# PUColab

Plataforma colaborativa para alunos da PUC-Rio: materiais de estudo e fóruns por disciplina, calendário de provas e entregas e fluxograma do curso. Uma espécie de "Reddit acadêmico".

O app fica em `puccolab/` (Next.js + Supabase). `PUColab.html` é o protótipo original, sem back-end, mantido só como referência.

## Funcionalidades

- **Materiais e fóruns** por disciplina, com votos, comentários, salvos, busca e referência a outras publicações.
- **Envio de arquivos** (PDF, imagem, TXT, ZIP, DOCX, PPTX, até 20 MB) com barra de progresso e antivírus: o material só aparece depois de aprovado.
- **Inscrição na disciplina**: "Estou cursando" (avisos, calendário e novas postagens) ou "Tenho interesse" (só novas postagens).
- **Calendário** de provas, entregas e atividades complementares, com lembretes 7 dias antes, 1 dia antes e no dia.
- **Fluxograma do curso** (39 cursos) com pré-requisitos, ligado às **Matérias já cursadas**.
- **Notificações**, **pontos de honra**, **denúncias** e moderação.
- Contas de aluno, professor e admin; tema claro e escuro; layout responsivo.

## Demonstração

| | |
| --- | --- |
| **Votos e filtros** | **Tema claro e escuro** |
| ![Votos e filtros](docs/gifs/feed.gif) | ![Tema claro e escuro](docs/gifs/tema.gif) |
| **Publicar material**, com progresso do envio | **Inscrição na disciplina**: interessado ou cursando |
| ![Publicar material](docs/gifs/publicar.gif) | ![Inscrição na disciplina](docs/gifs/inscricao.gif) |
| **Fluxograma**: arrastar, abrir a disciplina e avançar o período | **Matérias já cursadas**: "Passei em todas" |
| ![Fluxograma](docs/gifs/fluxograma.gif) | ![Matérias já cursadas](docs/gifs/cursadas.gif) |

## Tecnologias

Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · Zustand · Supabase (Postgres com RLS, Auth, Storage, pg_cron) · VirusTotal · Vitest

## Como rodar

Precisa de Node.js 20.9 ou mais recente.

```bash
git clone https://github.com/AndreyCoosta/PUColab.git
cd PUColab/puccolab
npm install
cp .env.example .env.local
npm run dev
```

Abra <http://localhost:3000>.

### Variáveis de ambiente (`.env.local`)

| Variável | Para quê |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Endereço do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Chave pública (`sb_publishable_…`) |
| `SUPABASE_SECRET_KEY` | Chave secreta (`sb_secret_…`), só no servidor |
| `VIRUSTOTAL_API_KEY` | Antivírus (conta gratuita em virustotal.com) |
| `CRON_SECRET` | Senha da rota `/api/cron/scan` |

Nunca envie o `.env.local` para o Git.

### Banco de dados

Rode as migrações de `puccolab/src/lib/supabase/migrations/` no SQL Editor do Supabase, em ordem (`0001` a `0028`). O topo de cada arquivo explica o que ele muda.

Para virar admin: `update public.profiles set is_admin = true where id = (select id from auth.users where email = 'seu@email');`

### Fila do antivírus

Para terminar as verificações de quem fechou a página antes do resultado, chame `GET /api/cron/scan` a cada 1–2 minutos com `Authorization: Bearer <CRON_SECRET>`. Pelo próprio Supabase (pg_cron + pg_net):

```sql
select cron.schedule('puccolab-scan', '* * * * *', $$
  select net.http_get(
    url := 'https://SEU-SITE/api/cron/scan',
    headers := jsonb_build_object('Authorization', 'Bearer SEU_CRON_SECRET')
  );
$$);
```

O plano gratuito do VirusTotal permite 4 consultas por minuto e 500 por dia, só para uso não comercial.

### Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` / `npm run start` | Build e servidor de produção |
| `npm run lint` | ESLint |
| `npm test` | Testes (Vitest) |
| `npm run baixar-disciplinas` + `npm run importar-disciplinas -- disciplinas-puc.csv` | Atualiza o catálogo da PUC (gera a `0019`) |
| `npm run baixar-ementas -- disciplinas-puc.csv` + `npm run gerar-fluxogramas -- disciplinas-puc.csv ementas-puc` | Atualiza os fluxogramas (gera a `0023`) |

O CI roda lint, testes e build a cada push.

## Estrutura

```
puccolab/src/
├── app/          # páginas (App Router) e rotas do servidor em api/
├── components/   # componentes da interface
├── lib/          # regras puras (fluxograma, calendário, antivírus...) e supabase/ (clientes e migrações)
├── store/        # estado do cliente e chamadas ao Supabase (Zustand)
└── proxy.ts      # renova a sessão a cada requisição
```

## Limitações

- O cadastro aceita qualquer e-mail (ainda sem restrição a e-mails da PUC).
- Ainda não dá para editar publicações nem comentários, só apagar.
- As tabelas de moderação foram criadas direto no banco e ainda não têm migração no repositório.
