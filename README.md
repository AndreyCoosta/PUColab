# PUColab

**PUColab** é uma plataforma colaborativa pensada para estudantes da PUC compartilharem materiais de estudo, tirarem dúvidas em fóruns por disciplina e acompanharem horários de monitoria — uma espécie de "Reddit acadêmico" restrito à comunidade da universidade.
 
Este repositório contém a **versão em Next.js + Tailwind + Supabase** (pasta `puccolab/`) e o **protótipo navegável original em HTML/CSS/JS** (`PUColab.html`, sem back-end, mantido como referência).

> Na versão Next.js os dados (materiais, fóruns, comentários, votos, salvos e arquivos) ficam no Supabase e são compartilhados entre todos os usuários.
 
---

## ✨ Funcionalidades

- **Compartilhamento de materiais** — resumos, provas antigas, listas de exercícios, slides e anotações, associados a uma disciplina.
- **Fórum de discussão** — posts com tags (Dúvida, Discussão, Aviso, Recurso) por disciplina.
- **Contas de usuário** (cadastro e login por e-mail e senha, via Supabase Auth).
- **Envio de arquivos** (PDF, imagens, DOCX, PPTX, ZIP, TXT, até 20 MB) para o Supabase Storage.
- **Verificação antivírus** com a API gratuita do VirusTotal — o material só aparece para a turma depois de aprovado (veja [Verificação de arquivos](#-verificação-de-arquivos-virustotal)).
- **Sistema de votos** (upvote/downvote) para materiais, posts e comentários.
- **Comentários** em materiais e posts, com os **mais votados primeiro** (no empate, o mais antigo).
- **Apagar publicações e comentários** — o autor apaga o próprio material, fórum ou comentário, com janela de confirmação.
- **Notificações** (sino no topo, com o número de não lidas e atualização em tempo real) — comentários no seu post, upvotes no seu post e nos seus comentários (uma notificação só por post ou comentário, que volta para o topo e atualiza o total a cada novo upvote) e mensagens da plataforma.
- **Denúncias** — qualquer post, material ou comentário de outra pessoa pode ser denunciado, com o motivo (spam, assédio, discurso de ódio, violência, conteúdo sexual, suicídio/automutilação, informação falsa, plágio, fraude acadêmica, dados pessoais ou outro) e detalhes opcionais. Uma denúncia por pessoa por conteúdo; a denúncia guarda uma cópia do conteúdo para a moderação, e o total de denúncias de cada conteúdo só é visível para admins (que recebem uma notificação).
- **Conta de admin** — permissão separada do vínculo (aluno/ex-aluno/professor). No menu lateral, o admin tem o **Painel de controle** (visão geral, fila de denúncias agrupadas por conteúdo com resolver/descartar/suspender/apagar, conteúdo fora do ar — bloqueado pelo antivírus, em análise ou suspenso — e envio de notificação para todos ou por matéria, vínculo, curso, pessoas específicas ou só admins) e a **Área de testes** (notificação de teste, publicações de teste visíveis só para admins e limpeza dos dados de teste). Admins podem suspender, reativar e apagar publicações e apagar comentários de outras pessoas; o autor recebe um aviso com o motivo. No sino, o admin vê três cores: normal, **vermelha** (denúncias e material bloqueado) e **amarela** (testes).
- **Moderação em casos** — cada post, material ou comentário denunciado vira um caso, com as denúncias agrupadas por motivo. Um admin **assume a análise** (os outros veem quem está com o caso). Para cada motivo: **absolver** (o motivo não pode mais ser usado contra aquele conteúdo; os outros motivos seguem em análise) ou **aplicar punição** (motivos confirmados + justificativa obrigatória; o conteúdo é **escondido**, não apagado, e o autor recebe os motivos). Dá para restaurar depois. Tudo fica no **histórico de moderação** do painel.
- **Punição de contas** — ao aplicar uma punição num caso (ou em “Conteúdo fora do ar”, como num material malicioso), o admin pode também **suspender** a conta por um prazo (1, 3, 7, 30 dias ou personalizado) ou **bani-la**. Conta suspensa **só vota** (não publica, não comenta, não denuncia) e vê, no menu da conta e em `/conta`, a explicação e um **temporizador** até o fim. Conta banida **só vê e baixa** o material. O bloqueio é feito no banco (RLS), não só na tela. Admins podem retirar a punição antes da hora; tudo vai para o histórico e a pessoa é avisada.
- **Contexto para a moderação** — cada caso mostra o histórico do autor (publicações suspensas/removidas, bloqueios do antivírus, punições atuais e anteriores) e a **taxa de acerto de cada denunciante** (“8 de 10 denúncias confirmadas”), com selo confiável / neutro / muitas improcedentes.
- **Apelos** — quem teve uma publicação removida ou suspensa, um comentário removido, ou a conta suspensa ou banida pode **fazer um apelo** (um por decisão), explicando por que a decisão deveria ser revista; a conta banida também consegue apelar. Os admins recebem um aviso e decidem na aba **Apelos** do painel: **aceitar** desfaz a decisão (o conteúdo volta ou a punição sai; numa remoção vinda de denúncias, elas passam a contar como improcedentes) e **negar** mantém, com resposta obrigatória. A pessoa recebe a resposta. No menu da conta aparece a “Situação do apelo: Em análise”; banimento com o apelo negado vira “Conta banida definitivamente” (continua podendo ver e baixar). Tudo vai para o histórico de moderação. Restaurar um conteúdo pelo painel também vale como decisão revista (as denúncias passam a improcedentes) e fecha o apelo pendente; publicação fora do ar some dos avisos de nova publicação e aparece como “indisponível” onde foi citada.
- **Notificações levam ao que mencionam** — comentário e upvote em comentário rolam até o comentário (destacado); denúncias abrem o caso no painel; material bloqueado abre o item em “Conteúdo fora do ar”; avisos da moderação abrem a publicação; mensagens da plataforma abrem numa janela com o texto inteiro.
- **Pontos de honra** — cada pessoa tem pontos, mostrados ao lado do nome nos posts, materiais e comentários, que dão credibilidade ao que ela publica: +5 por publicação (material só depois de aprovado no antivírus), +1 por comentário, +2 por upvote recebido numa publicação e +1 num comentário (downvote desconta; o próprio voto não conta), −20 por denúncia confirmada por um admin, nunca abaixo de zero. Publicação ou comentário conta pontos até a moderação puni-lo (suspender ou remover); a partir daí, ele e os votos dele deixam de contar, e voltam se o conteúdo for restaurado (0032). O banco recalcula sozinho a cada voto, publicação, comentário ou denúncia, e ninguém edita os próprios pontos. O menu do perfil mostra de onde vêm os seus. As regras ficam em `public.honor_rules()` (0020) e em `HONOR_RULES` (`src/store/useStore.ts`).
- **Favoritos** — salvar itens para acessar depois.
- **Busca** por título, código ou nome da disciplina.
- **Navegação por departamento e disciplina**, com listagem lateral (departamentos começam fechados) e página "Todas as matérias" com filtro por código, nome e departamento — pensada para o catálogo inteiro da PUC.
- **Matérias já cursadas** (`/cursadas`) — as disciplinas que a pessoa já fez, agrupadas por período, com link para o conteúdo de cada uma. No cadastro, o aluno já recebe como cursadas as do currículo dos períodos anteriores ao dele; marcar uma matéria como cursada a tira de "Minhas disciplinas".
- **Cadastro de novas disciplinas "on the fly"**, direto pelos formulários de envio.
- **Fluxograma do curso** (`/fluxograma`) — as disciplinas por período com as setas de pré-requisitos, para o aluno montar a própria periodização: ele diz em que período está, marca o que já cursou arrasta as disciplinas (ou escolhe o período no painel da disciplina) e cria mais períodos pelo "+" ao lado do último; no celular, segura o dedo na disciplina para arrastar. Também dá para adicionar disciplinas de fora do currículo do curso; o resto se reorganiza respeitando pré-requisitos, co-requisitos, créditos exigidos e a carga máxima por período. O plano é salvo na conta pelo botão Salvar (ou Ctrl+S), e salvar exige login: o visitante monta o fluxograma e, ao ir entrar para salvar, o que ele montou volta depois do login; com mudanças não salvas, trocar de curso ou de página pergunta se quer salvar ou descartar, e fechar a guia mostra o aviso do navegador. Tem o fluxograma dos 39 cursos da 0019: Ciência da Computação conferido à mão (0021) e os outros gerados das periodizações e ementas do site da PUC (0023), com créditos, blocos de optativas e pré/co-requisitos.
- **Calendário** na lateral direita — pode ser minimizado, navega entre os meses e permite marcar dias (as marcações ainda não são salvas).
- **Feedback visual** com toasts e modais para as ações principais.
- **Layout responsivo** (menu lateral vira drawer no mobile; no computador ele pode ser minimizado ou ter a largura ajustada, e a escolha fica salva no navegador).
- **Tema claro e escuro** — segue o sistema por padrão; o botão no topo alterna e a escolha fica salva no navegador.
- **Publicação em overlay** — o botão Publicar abre, sobre a página atual, a escolha entre enviar material ou criar fórum, e depois o formulário.

## 🧭 Visão completa do produto (conceito)
 
Além do que já está no protótipo, o design do produto prevê um conjunto mais amplo de funcionalidades, pensadas para uma versão com back-end e usuários reais:
 
**Acesso e identidade**
- Login restrito com **matrícula da PUC**, para garantir que só membros da instituição usem a plataforma e reduzir contas falsas.
- Senhas não são armazenadas, por segurança.
- Perfil de usuário com foto e bio.
- Contas de **professor** com permissões diferenciadas (podem solicitar remoção de material próprio publicado sem autorização).
**Calendário de monitorias**
- Monitores cadastram matéria, horário e sala de aula.
- Calendário mensal — ao clicar em um dia, mostra as monitorias daquele dia.
- Busca/seleção de disciplina específica (ex.: `CTC4002`) para filtrar o calendário só pelos horários daquela matéria.
**Fóruns e posts**
- Publicações podem ser feitas por qualquer membro da comunidade (aluno ou professor).
- Lista de **fóruns acessados recentemente**.
- Toda publicação tem área de comentários e pode ser votada (upvote/downvote) — posts com mais upvotes são mais recomendados.
- Botão de **denúncia** em posts e comentários, para sinalizar conteúdo inadequado.
- Possibilidade de **marcar/referenciar outros posts**, evitando reexplicar algo que já foi respondido.
**Moderação e segurança**
- Sistema de revisão antes da publicação: o post passa por um grupo de **moderadores escolhidos**, que avaliam o conteúdo.
  - 3 avaliações positivas → post aprovado e publicado automaticamente.
  - 3 avaliações negativas → post recusado.
  - Prazo de até 24h para a revisão.
- Comentários passam por verificação automática de uma IA (com botão de denúncia como reforço).
- Arquivos e PDFs enviados passam por antivírus antes da publicação.
- Conteúdo ofensivo (discurso de ódio, racismo, homofobia etc.) pode ser encaminhado à PUC para tratamento institucional.
**Reputação**
- Os **pontos de honra** já estão implementados (veja Funcionalidades). Falta a moderação antes da publicação, em que quem tem muitos pontos poderia pular a revisão.
**Organização por trajetória acadêmica**
- **Busca de disciplinas** que o usuário ainda não cursa/não tem, permitindo conhecer ou ajudar em outras matérias.
> As seções acima refletem o conceito de produto do FigJam e ainda **não estão implementadas** no protótipo HTML deste repositório — servem como roteiro para próximas iterações.

## 🖼️ Estrutura da interface

Layout em três colunas, no estilo Reddit / Stack Overflow:

- **Sidebar esquerda** — navegação por departamento e disciplina, atalho para itens salvos.
- **Coluna central** — feed de materiais e posts, com abas, filtros e ordenação.
- **Sidebar direita** — calendário (minimizável).


## 🛠️ Tecnologias

Versão Next.js (`puccolab/`):

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS 4**
- **Supabase** (Postgres com RLS, Auth e Storage) via `@supabase/ssr`
- **Zustand** (estado global no cliente)
- **Vitest** (testes unitários)
- **lucide-react** (ícones)

Protótipo original (`PUColab.html`):

- **HTML5**, **CSS** e **JavaScript**
- Fontes: [Space Grotesk](https://fonts.google.com/specimen/Space+Grotesk), [Work Sans](https://fonts.google.com/specimen/Work+Sans) e [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono) (Google Fonts)

## 🚀 Como rodar

O repositório tem duas versões do PUColab:

| Pasta / arquivo | O que é |
|---|---|
| `puccolab/` | **Versão nova** em Next.js (App Router) + Tailwind CSS 4 + TypeScript + Zustand |
| `PUColab.html` | Protótipo original em um único HTML (mantido como referência) |

### Versão Next.js (`puccolab/`)

Pré-requisito: **Node.js 20.9 ou mais recente** (`node -v` pra conferir).

```bash
git clone https://github.com/AndreyCoosta/PUColab.git
cd PUColab/puccolab
npm install
cp .env.example .env.local   # e preencha as variáveis (veja os comentários no arquivo)
npm run dev
```

Antes do primeiro uso, rode as migrações no **SQL Editor** do Supabase, em ordem:
`src/lib/supabase/migrations/0001_init.sql`, `0002_fixes.sql`, `0003_advisors.sql`, `0004_material_arquivo.sql`, `0005_disciplinas_computacao.sql`, `0006_virustotal.sql`, `0007_storage_sem_apagar.sql`, `0008_votos_comentarios.sql`, `0009_perfil_vinculo.sql`, `0010_notificacoes.sql`, `0011_notificacao_upvote_comentario.sql`, `0012_curso_disciplinas.sql`, `0013_denuncias.sql`, `0014_calendario.sql`, `0015_calendario_disciplina.sql`, `0016_calendario_detalhes.sql`, `0017_notificacao_eventos.sql`, `0018_disciplinas_cursadas.sql`, `0019_todas_disciplinas.sql`, `0020_pontos_de_honra.sql`, `0021_fluxograma.sql`, `0022_fluxograma_extras.sql`, `0023_fluxograma_todos_os_cursos.sql`, `0024_feed_paginado.sql`, `0025_professor_sem_pontos.sql`, `0026_atividade_por_departamento.sql`, `0027_disciplina_so_admin.sql` `0028_inscricoes_e_cursadas.sql`, `0029_admin.sql`, `0030_moderacao_casos.sql`, `0031_punicoes_usuario.sql`, `0032_pontos_sem_conteudo_punido.sql` `0033_eventos_conta_punida.sql`, `0034_apelos.sql` e `0035_ajustes_moderacao.sql`.

As migrações 0029–0035 (conta de admin e moderação) nasceram numa branch em paralelo e foram renumeradas para vir depois das 0024–0028; elas mantêm o que essas criaram (aviso de nova publicação, eventos por departamento, disciplina só por admin).

**Catálogo de disciplinas**: a `0019` traz as ~1.950 disciplinas citadas nas periodizações dos cursos de graduação ([site da PUC-Rio](https://www.puc-rio.br/ensinopesq/ccg/cursos.html)) e o currículo atual de 39 cursos, com o período de cada disciplina (usado no cadastro para sugerir "Minhas disciplinas" e as "Já cursadas"). Para atualizar quando a PUC mudar os currículos (dentro de `puccolab/`):

```bash
npm run baixar-disciplinas
npm run importar-disciplinas -- disciplinas-puc.csv
```

O primeiro baixa as páginas dos cursos (uma por segundo) e grava `disciplinas-puc.csv`; o segundo gera de novo a `0019`.

**Fluxograma de todos os cursos** (créditos, blocos de optativas e as setas de pré-requisitos): com o `disciplinas-puc.csv` em mãos,

```bash
npm run baixar-ementas -- disciplinas-puc.csv
npm run gerar-fluxogramas -- disciplinas-puc.csv ementas-puc
```

O primeiro baixa a ementa de cada disciplina (uma por segundo, ~1h na primeira vez; as que já estão em `ementas-puc/` não são baixadas de novo) e o segundo gera a `0023`. Das alternativas de pré-requisito que a PUC lista, vale a formada só por disciplinas do currículo do curso, a que exige menos; requisito que contradiz a periodização oficial é descartado e listado. Conferido contra Ciência da Computação (feito à mão na 0021): 42 dos 46 requisitos iguais e nenhum a mais; os 4 que faltam dependem do PDF do currículo e não estão nas ementas (por isso Ciência da Computação fica de fora da 0023). A página de cada curso e qual tabela é o currículo atual ficam em `scripts/baixar-disciplinas-puc.mjs`; o departamento sai do prefixo do código (`src/lib/departamentos.json`). A migração pode rodar de novo: não apaga disciplinas nem muda as que já foram organizadas. O importador também aceita um CSV/JSON qualquer com código e nome. Medicina e Nutrição não publicam os códigos das disciplinas no site e ficam de fora.

Depois abra <http://localhost:3000>.

Outros comandos (rodar dentro de `puccolab/`):

```bash
npm run build   # gera a versão de produção
npm run start   # sobe a versão de produção (depois do build)
npm run lint    # verifica o código com o ESLint
npm test        # roda os testes unitários (Vitest)
```

O CI (`.github/workflows/ci.yml`) roda lint, testes e build a cada push.

Estrutura principal:

```
puccolab/src/
├── app/                   # rotas (App Router)
│   ├── page.tsx           # /                  → feed
│   ├── materias/          # /materias          → todas as matérias
│   │   └── [code]/        # /materias/INF1010  → página da matéria
│   ├── fluxograma/        # /fluxograma        → fluxograma do curso e plano de períodos
│   ├── material/[id]/     # /material/m1       → detalhe do material
│   ├── post/[id]/         # /post/p1           → detalhe do fórum
│   ├── admin/             # /admin             → painel de controle (só admins)
│   │   └── testes/        # /admin/testes      → área de testes (só admins)
│   ├── login/             # /login             → entrar / criar conta
│   ├── auth/confirm/      # destino do link de confirmação de e-mail
│   ├── api/               # rotas do servidor: verificação (scan/[id], cron/scan), download/[id],
│   │                      #   apagar publicação (items/[id]) e comentário (comments/[id])
│   ├── layout.tsx         # topbar + sidebars + tema salvo (fontes via next/font)
│   └── globals.css        # tema do Tailwind (cores e fontes)
├── components/            # Topbar, Sidebars, Calendar, ItemCard, ItemDetail, PublishForm, ConfirmDialog, NotificationBell, ReportDialog...
│   └── admin/             # painel de controle, fila de denúncias, conteúdo moderado, envio de notificação, área de testes
├── lib/                   # types.ts, data.ts (listas fixas), utils.ts, files.ts, scan/ (VirusTotal), supabase/ (clientes e migrações)
├── store/                 # useStore (dados do Supabase), useNotifications (sino) e useUI (busca, filtros, menu, toast)
└── proxy.ts               # renova a sessão do Supabase a cada requisição
```

### 🛡️ Verificação de arquivos (VirusTotal)

Todo material enviado passa por duas etapas no servidor (`src/lib/scan/`) antes de aparecer para os outros usuários:

1. **Inspeção local** (`policy.ts`): o servidor abre o arquivo e confere se o conteúdo bate com a extensão — um `.exe` renomeado para `.pdf` é barrado. Executáveis, scripts, atalhos, documentos com macro e compactados que não sejam ZIP são proibidos já no envio. Em ZIP, DOCX e PPTX, a lista interna é verificada: nada de executáveis/scripts, ZIP dentro de ZIP, arquivos com senha, macros (`vbaProject.bin`), ActiveX ou "bombas" de descompactação.
2. **Antivírus** (`virustotal.ts`): o servidor procura o SHA-256 no VirusTotal (resultado instantâneo se o arquivo já é conhecido) e, se não for, envia o arquivo e acompanha a análise. O limite de acusações depende do risco do formato:

| Formato | Risco | Bloqueia com |
|---|---|---|
| ZIP | alto | 1 antivírus "malicioso" ou 2 "suspeito" |
| PDF, DOCX, PPTX | médio | 2 antivírus "malicioso" |
| PNG, JPG, WEBP, TXT | baixo | 3 antivírus "malicioso" |

Um veredito malicioso de sandbox, quando o VirusTotal já tem um para o arquivo, bloqueia qualquer formato (o plano gratuito não permite pedir análise dinâmica).

Enquanto está **em análise**, só o autor vê o material (garantido pelo RLS). **Aprovado**, ele aparece para todos. **Bloqueado**, o arquivo é apagado do bucket e o autor vê o motivo. O bucket é privado: o download passa por `/api/download/<id>`, que só gera link temporário para arquivo aprovado.

**Configuração** (variáveis em `.env.local`; em produção, nas variáveis de ambiente do host):

- `SUPABASE_SECRET_KEY` — chave secreta do Supabase (*Project Settings → API Keys*).
- `VIRUSTOTAL_API_KEY` — crie uma conta gratuita em <https://www.virustotal.com> e copie a chave no seu perfil.
- `CRON_SECRET` — senha longa e aleatória para o agendador.

**Fila em segundo plano**: a página do material acompanha a análise enquanto o autor está nela. Para terminar as verificações de quem fechou a página (e os materiais antigos, que a migração 0006 coloca na fila), chame `GET /api/cron/scan` a cada 1–2 minutos com o cabeçalho `Authorization: Bearer <CRON_SECRET>`. Um jeito que funciona em qualquer host é o próprio Supabase (extensões **pg_cron** e **pg_net**), no SQL Editor:

```sql
select cron.schedule('puccolab-scan', '* * * * *', $$
  select net.http_get(
    url := 'https://SEU-SITE/api/cron/scan',
    headers := jsonb_build_object('Authorization', 'Bearer SEU_CRON_SECRET')
  );
$$);
```

**Limites e cuidados do plano gratuito**: 4 requisições por minuto e 500 por dia (cada material gasta de 1 a ~4); se a cota acabar, os materiais ficam na fila e são tentados depois. Os termos do VirusTotal permitem a API pública só para uso **não comercial**, e os arquivos enviados ficam disponíveis para a comunidade de segurança do VirusTotal — não envie nada sigiloso.

### Protótipo HTML (`PUColab.html`)

Não tem dependências nem build: basta abrir o arquivo no navegador (duplo clique) ou servir a pasta:

```bash
npx serve .
# ou
python3 -m http.server
```

## ⚠️ Limitações atuais

- O cadastro aceita qualquer e-mail; ainda não há restrição a e-mails/matrículas da PUC.
- Todos os itens são carregados de uma vez (sem paginação) — suficiente para o volume atual.
- Ainda não há tela para editar publicações nem comentários (apagar já é possível).
- Para tornar alguém admin (só pelo SQL Editor, de propósito): `update public.profiles set is_admin = true where id = (select id from auth.users where email = 'email@da.pessoa');`. Quem é admin não é público: o site pergunta pela função `is_admin()`, que só responde sobre a própria conta.
- As notificações podem ser desligadas por completo ou tipo por tipo (tabela `notification_settings`), mas ainda não há tela para isso: ela virá com o perfil do usuário.
- Mensagens da plataforma já podem ser enviadas pelo servidor (`sendPlatformNotification`, com a chave secreta), mas ainda não há tela para escrevê-las: ela virá com as contas de admin.
- Os comentários são reordenados por votos ao abrir a página ou quando entra/sai um comentário, não a cada voto (para o comentário não "pular" debaixo do mouse).
- O protótipo `PUColab.html` continua sem back-end, guardando tudo no `localStorage`.

## 📌 Status

Versão funcional com back-end real (Supabase), cobrindo o fluxo central de contas, materiais, fóruns, comentários, votos e notificações, com verificação antivírus dos arquivos enviados (VirusTotal). As funcionalidades de identidade institucional (login com matrícula PUC), calendário de monitorias, moderação/revisão de posts (contas de admin), verificação de comentários por IA e sistema de medalha de honra fazem parte do conceito de produto e são os próximos passos de desenvolvimento.

