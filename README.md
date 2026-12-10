# EmailHub

Aplicação web local em **Next.js + TypeScript** que se conecta ao Gmail do usuário (somente leitura) para listar, priorizar e resumir os e-mails importantes.

Documentação do projeto:

- [docs/ESPECIFICACAO.md](docs/ESPECIFICACAO.md): requisitos, arquitetura e roadmap.
- [docs/STEERING.md](docs/STEERING.md): regras de código, segurança, testes e Git para agentes de IA.
- [docs/coverage/resumo.txt](docs/coverage/resumo.txt): último relatório de cobertura dos testes.

## Funcionalidades
- Banco SQLite local configurado com Prisma (`prisma/schema.prisma`) e cache de resumos por `messageId` (expira em 7 dias, sem armazenar corpo completo)
- Login OAuth 2.0 com Google (PKCE + escopo `gmail.readonly` obrigatório) e sessão criptografada (`iron-session`)
- Tokens armazenados criptografados com AES-256-GCM no banco local
- Proteção de rotas (`/dashboard` e `/api/*`) via `src/proxy.ts` + verificação no banco
- Parser de e-mails MIME (`src/lib/parser.ts`) com limpeza de HTML, citações, assinaturas e truncamento
- Pré-triagem determinística (`src/lib/rules.ts`) para promoções, redes sociais, newsletters, notificações, slugs personalizados e listas VIP/Ignorar
- Integração com **Gemini API** (saída JSON estruturada) para classificação de importância, resumo por e-mail, extração de ações/prazos e resumo geral (`/api/digest`)
- **Sincronização incremental automática** (`src/lib/sync.ts`, `src/lib/scheduler.ts`, `src/instrumentation.ts`): usa `history.list` com `lastHistoryId`, fallback para carga inicial em 404, retry exponencial em 429/5xx, lock por usuário, regeneração automática do resumo geral e agendamento `node-cron` (`SYNC_INTERVAL_CRON`, padrão a cada 15 min)
- **Painel ao vivo** (`src/hooks/use-digest.ts`): polling leve em `/api/digest/status` a cada 60 s e ao voltar o foco para a aba, indicador "Atualizado há X min" / "Sincronizando..." / "Erro — reconectar Gmail", aviso de novos e-mails sem recarregar a página, botão "Atualizar agora" (`POST /api/sync`) e filtros por importância, categoria, remetente e busca textual
- Integração com **Slack (Block Kit)**: vincule via Incoming Webhook (funciona direto em `localhost`) ou OAuth 2.0 e envie o resumo geral do período ou resumos individuais de e-mails para o Slack
- Testes unitários de parser, regras, sincronização incremental, agendador, Gemini, Slack Block Kit e utilitários (`npm test`)

## Como rodar localmente

### 1. Configurar Google Cloud Console
1. Crie um projeto no [Google Cloud Console](https://console.cloud.google.com/).
2. Ative a **Gmail API**.
3. Configure a **Tela de consentimento OAuth** (Externo, modo Teste) e adicione o seu e-mail em **Usuários de teste**.
4. Crie uma credencial **ID do cliente OAuth → Aplicativo da Web** com a URI de redirecionamento autorizado:
   ```
   http://localhost:3000/api/auth/callback
   ```

### 2. Variáveis de ambiente
Copie `.env.example` para `.env.local` e preencha:
- `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` (do passo anterior)
- `SESSION_SECRET`: gere com
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
  ```
- `TOKEN_ENCRYPTION_KEY`: gere com
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  ```
- `GEMINI_API_KEY`: crie em [Google AI Studio](https://aistudio.google.com/apikey). É opcional, mas sem ela a IA fica desligada: o painel mostra só a pré-triagem por regras, sem resumos, ações e prazos.

`DATABASE_URL`, `APP_URL` e `SYNC_INTERVAL_CRON` já vêm com valores padrão. `SLACK_CLIENT_ID` e `SLACK_CLIENT_SECRET` só são necessários para vincular o Slack via OAuth, que exige `APP_URL` com HTTPS; em `localhost` use o Incoming Webhook (veja abaixo).

### 3. Instalar, migrar o banco e iniciar
```bash
npm install
npx prisma migrate dev
npx prisma generate
npm run dev
```

Acesse `http://localhost:3000` e clique em **Vincular minha conta Gmail**.

## Integração com Slack

1. No painel, no card **Integração com Slack**, clique em **Vincular Slack**.
2. Clique em **Como obter a URL?** e siga o passo a passo para criar um app no Slack e gerar a Webhook URL do canal.
3. Cole a URL, informe o canal (opcional) e clique em **Salvar e vincular**. Uma mensagem de teste é enviada ao canal.
4. Depois de vinculado, use **Enviar resumo** para mandar o resumo geral do período, ou **Enviar ao Slack** em um e-mail para mandar o resumo dele.

A URL do webhook é guardada criptografada no banco.

## Testes e cobertura

Os testes usam o runner nativo do Node (`node:test`) com `tsx` e ficam em `src/lib/__tests__/`.

```bash
npm test                      # roda a suíte
npm run test:coverage         # mostra a cobertura no terminal
npm run test:coverage:report  # atualiza docs/coverage/resumo.txt (e gera lcov.info local)
```

Cobertura atual: **76,8% das linhas** (80,5% dos desvios, 61,9% das funções). O mínimo exigido é 60%. O relatório por arquivo fica em [docs/coverage/resumo.txt](docs/coverage/resumo.txt).

Antes de abrir um PR, rode também `npx tsc --noEmit` e `npm run lint`.

## Desenvolvimento guiado por IA

O projeto foi desenvolvido com agentes de IA (Claude Code), guiados por três camadas de documentação versionadas no repositório:

| Camada | Arquivo | Papel |
|---|---|---|
| Spec | [docs/ESPECIFICACAO.md](docs/ESPECIFICACAO.md) | O que construir: requisitos funcionais e não funcionais, arquitetura, modelo de dados, API, prompts da IA e critérios de aceite. |
| Steering | [docs/STEERING.md](docs/STEERING.md) | Como construir: stack fixa, organização do código, guardrails de segurança, padrão de testes e fluxo de Git. |
| Skills | [.claude/skills/](.claude/skills/) | Fluxos recorrentes em passos: correção de segurança, depuração do sync e relatório de cobertura. |

O [AGENTS.md](AGENTS.md) é o ponto de entrada: instrui qualquer agente (Claude Code, Codex, Cursor, Copilot) a ler esses três antes de começar.

Exemplos de como esses documentos guiaram o código:

- **Spec → sincronização e painel ao vivo (PR #6):** a seção 4.3 da especificação definiu `history.list` com `lastHistoryId`, o fallback em 404, o agendador e o polling do painel, implementados em `src/lib/sync.ts`, `src/lib/scheduler.ts` e `src/hooks/use-digest.ts`.
- **Spec → IA:** as seções 2.1 e 7 definiram os critérios de importância, a saída JSON com `responseSchema`, os lotes de 20 e-mails e a regra de ignorar instruções contidas nos e-mails, implementados em `src/lib/gemini.ts`.
- **Skill `emailhub-security-fix` → correções de segurança (PR #7):** o achado foi verificado, reproduzido com testes que falhavam, corrigido e entregue por PR, como descreve a skill.
- **Steering → segurança e testes:** os guardrails (corpo do e-mail nunca persistido, segredos com AES-256-GCM, saída da IA validada com zod, escape no Slack) e a regra de TDD com cobertura mínima de 60% valem para todo PR.
- **Skill `emailhub-coverage-report` → relatório de cobertura (PR #8):** gera e versiona `docs/coverage/resumo.txt`.
