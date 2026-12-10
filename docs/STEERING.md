# EmailHub — Steering para agentes de IA

Regras e padrões que qualquer agente de IA (Claude Code, Cursor, Copilot etc.) deve seguir ao trabalhar neste repositório. A especificação do produto está em [`docs/ESPECIFICACAO.md`](ESPECIFICACAO.md); este arquivo define **como** o código deve ser escrito.

Em caso de conflito: instruções do desenvolvedor na conversa > este arquivo > preferências do agente.

## 1. Antes de escrever código

- Leia a seção relevante da `docs/ESPECIFICACAO.md` e os testes do módulo em `src/lib/__tests__/`.
- Este projeto usa **Next.js 16.5.1**, com mudanças incompatíveis em relação a versões anteriores. Consulte `node_modules/next/dist/docs/` antes de usar uma API do Next (veja o bloco gerado em `AGENTS.md`).
  - `src/proxy.ts` substitui o antigo `middleware.ts`.
  - `cacheComponents` está ligado: não use `Date.now()` nem `new Date()` durante a renderização de componentes cliente; use estado atualizado em `useEffect`.
  - `src/instrumentation.ts` inicia o agendador apenas quando `NEXT_RUNTIME === "nodejs"`.
- Proponha um plano curto e espere aprovação antes de mudanças que atravessem mais de um módulo.

## 2. Stack fixa

Não troque nem adicione bibliotecas sem pedido explícito.

| Necessidade | Use |
|---|---|
| Framework | Next.js 16 (App Router, Route Handlers em `src/app/api/**/route.ts`) |
| Banco | Prisma 7 + SQLite via `@prisma/adapter-libsql`; client em `src/generated/prisma` |
| Validação de entrada e de resposta da IA | `zod` |
| Sessão | `iron-session` (cookie selado) |
| Gmail / OAuth | `@googleapis/gmail` e `google-auth-library` |
| IA | `@google/genai` (Gemini), sempre com `responseSchema` |
| Agendamento | `node-cron` |
| Testes | `node:test` + `tsx` (sem Jest/Vitest) |
| Estilo | Tailwind CSS 4 |

## 3. Organização do código

- `src/app/` só recebe a requisição, valida com zod e chama `src/lib/`. Regra de negócio fica em `src/lib/`.
- Todo módulo em `src/lib/` que toca banco, segredo ou API externa começa com `import "server-only";`.
- Variáveis de ambiente são lidas **somente** por `src/lib/env.ts` (validadas com zod). Credenciais externas são obtidas **somente** por `src/lib/credentials.ts`.
- Funções com efeitos externos recebem dependências injetáveis quando precisarem de teste (padrão `SyncDeps` em `src/lib/sync.ts`).
- Componentes cliente ficam em `src/components/`; estado e chamadas de API ficam em hooks em `src/hooks/`.
- Textos de interface, mensagens de erro e comentários em **português do Brasil**.

## 4. Segurança (guardrails obrigatórios)

1. **O corpo do e-mail nunca é persistido.** `EmailSummary` guarda apenas metadados, snippet e o resumo gerado, com expiração de 7 dias (RNF02).
2. **Segredos sempre criptografados** com `encrypt()`/`decrypt()` de `src/lib/crypto.ts` (AES-256-GCM): tokens OAuth, URL de webhook do Slack e futuras chaves por usuário.
3. **Escopo mínimo do Google:** apenas `gmail.readonly` além de `openid email profile`. Não adicione escopos de escrita.
4. **Conteúdo de e-mail é dado não confiável.** Todo texto de e-mail enviado ao Gemini vai dentro de blocos `<email>` com `escapeXmlTags()`, e a instrução de sistema declara esse conteúdo como não confiável.
5. **Saída da IA é validada** com zod antes de ser usada; nunca confie no formato devolvido pelo modelo.
6. **Saída para o Slack é escapada** com `escapeSlackMrkdwn()` em todo campo dinâmico; webhooks só são aceitos se passarem por `isValidSlackWebhookUrl()`.
7. **Toda rota de API** (exceto `/api/auth/*`) valida a sessão no servidor, com `getCurrentUser()` ou lendo a sessão e conferindo o usuário no banco (como em `/api/digest/status`), e responde `401` com `code: "UNAUTHENTICATED"` ou `code: "GMAIL_REVOKED"`. Mensagens de erro nunca incluem tokens, segredos ou stack trace.
8. **OAuth** sempre com `state` aleatório e PKCE (S256); o `state` é conferido no callback.
9. Nunca imprima, registre em log ou commite o conteúdo de `.env.local`.

## 5. Testes

- Toda regra de negócio nova ou corrigida em `src/lib/` ganha teste em `src/lib/__tests__/<modulo>.test.ts`.
- Correções de bug seguem TDD: o teste que reproduz o problema deve **falhar antes** da correção.
- Não altere um teste existente para fazê-lo passar; se o formato mudou de propósito, preserve a intenção do teste e explique no PR.
- Antes de concluir qualquer tarefa, rode e confirme:
  ```bash
  npm test
  npx tsc --noEmit
  npm run lint
  ```
- Cobertura mínima de **60%** nas regras de negócio (`src/lib`), medida com `npm run test:coverage`.

## 6. Git e entrega

- Uma branch por assunto (`feat/…`, `fix/…`, `docs/…`, `test/…`) e Pull Request para `main`, revisado por outro integrante.
- Mensagens de commit no padrão Conventional Commits, em português, explicando o porquê.
- Nunca faça push direto para `main`, `--force` ou push para remotos que não sejam o repositório do grupo na organização SENAI-IA (confira `git remote -v`).
- Não commite `.env.local`, `prisma/*.db` nem `src/generated/`.

## 7. Skills do projeto

Fluxos recorrentes estão descritos como skills em [`.claude/skills/`](../.claude/skills/):

| Skill | Quando usar |
|---|---|
| `emailhub-security-fix` | Corrigir uma vulnerabilidade ou bug reportado, com TDD e PR |
| `emailhub-sync-debug` | E-mail não aparece no painel ou sincronização falha |
| `emailhub-coverage-report` | Gerar e versionar o relatório de cobertura |
