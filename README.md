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
- **Sistema de votos** (upvote/downvote) para materiais e posts.
- **Comentários** em materiais e posts.
- **Favoritos** — salvar itens para acessar depois.
- **Busca** por título, código ou nome da disciplina.
- **Navegação por departamento e disciplina**, com listagem lateral.
- **Cadastro de novas disciplinas "on the fly"**, direto pelos formulários de envio.
- **Widgets** de destaque: matéria em destaque, top matérias e "sobre o projeto".
- **Feedback visual** com toasts e modais para as ações principais.
- **Layout responsivo** (menu lateral vira drawer no mobile).
- **Tema claro e escuro** — segue o sistema por padrão; o botão no topo alterna e a escolha fica salva no navegador.
- **Tela de publicação** (`/publicar`) — a pessoa escolhe entre enviar material ou criar fórum e vai para o formulário.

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
**Reputação — "Medalha de Honra"**
- Usuários que contribuem constantemente com a comunidade ganham uma medalha, marcando-os como confiáveis.
- Quem tem a medalha **pula a etapa de revisão/moderação** ao publicar.
- A medalha aparece ao lado de postagens e comentários do usuário, para destaque.
**Organização por trajetória acadêmica**
- Seção de **"Matérias já cursadas"**, organizada por período, para o usuário revisitar conteúdo de disciplinas antigas.
- **Busca de disciplinas** que o usuário ainda não cursa/não tem, permitindo conhecer ou ajudar em outras matérias.
> As seções acima refletem o conceito de produto do FigJam e ainda **não estão implementadas** no protótipo HTML deste repositório — servem como roteiro para próximas iterações.

## 🖼️ Estrutura da interface

Layout em três colunas, no estilo Reddit / Stack Overflow:

- **Sidebar esquerda** — navegação por departamento e disciplina, atalho para itens salvos.
- **Coluna central** — feed de materiais e posts, com abas, filtros e ordenação.
- **Sidebar direita** — matéria em destaque, ranking de disciplinas mais ativas e um bloco "sobre".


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
cp .env.example .env.local   # e preencha com a URL e a publishable key do seu projeto Supabase
npm run dev
```

Antes do primeiro uso, rode as migrações no **SQL Editor** do Supabase, em ordem:
`src/lib/supabase/migrations/0001_init.sql`, `0002_fixes.sql` e `0003_advisors.sql`.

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
│   ├── material/[id]/     # /material/m1       → detalhe do material
│   ├── post/[id]/         # /post/p1           → detalhe do fórum
│   ├── publicar/          # /publicar          → escolher entre material e fórum
│   │   └── [tipo]/        # /publicar/material ou /publicar/forum → formulário
│   ├── login/             # /login             → entrar / criar conta
│   ├── auth/confirm/      # destino do link de confirmação de e-mail
│   ├── layout.tsx         # topbar + sidebars + tema salvo (fontes via next/font)
│   └── globals.css        # tema do Tailwind (cores e fontes do protótipo)
├── components/            # Topbar, Sidebars, ItemCard, ItemDetail, PublishForm, ThemeToggle...
├── lib/                   # types.ts, data.ts (listas fixas), utils.ts, supabase/ (clientes e migrações)
├── store/                 # useStore (dados do Supabase) e useUI (busca, filtros, menu, toast)
└── proxy.ts               # renova a sessão do Supabase a cada requisição
```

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
- Ainda não há tela para editar ou apagar posts e comentários (o banco já permite ao autor).
- O protótipo `PUColab.html` continua sem back-end, guardando tudo no `localStorage`.

## 📌 Status

Versão funcional com back-end real (Supabase), cobrindo o fluxo central de contas, materiais e fóruns. As funcionalidades de identidade institucional (login com matrícula PUC), calendário de monitorias, moderação/revisão de posts, verificação por IA/antivírus e sistema de medalha de honra fazem parte do conceito de produto e são os próximos passos de desenvolvimento.

