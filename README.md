# EmailHub

Aplicação web local em **Next.js + TypeScript** que se conecta ao Gmail do usuário (somente leitura) para listar, priorizar e resumir os e-mails importantes.

Documentação completa dos requisitos e roadmap: [docs/ESPECIFICACAO.md](docs/ESPECIFICACAO.md).

## Estado atual (Sprint 3)
- Banco SQLite local configurado com Prisma (`prisma/schema.prisma`) e cache de resumos por `messageId` (expira em 7 dias, sem armazenar corpo completo)
- Login OAuth 2.0 com Google (PKCE + escopo `gmail.readonly` obrigatório) e sessão criptografada (`iron-session`)
- Tokens armazenados criptografados com AES-256-GCM no banco local
- Proteção de rotas (`/dashboard`, `/settings`, `/api/*`) via `src/proxy.ts` + verificação no banco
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

### 3. Instalar, migrar o banco e iniciar
```bash
npm install
npx prisma migrate dev
npx prisma generate
npm run dev
```

Acesse `http://localhost:3000` e clique em **Vincular minha conta Gmail**.
