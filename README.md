# EmailHub

Aplicação web local em **Next.js + TypeScript** que se conecta ao Gmail do usuário (somente leitura) para listar, priorizar e resumir os e-mails importantes.

Documentação completa dos requisitos e roadmap: [docs/ESPECIFICACAO.md](docs/ESPECIFICACAO.md).

## Estado atual (Sprint 2)
- Banco SQLite local configurado com Prisma (`prisma/schema.prisma`) e cache de resumos por `messageId` (expira em 7 dias, sem armazenar corpo completo)
- Login OAuth 2.0 com Google (PKCE + escopo `gmail.readonly` obrigatório) e sessão criptografada (`iron-session`)
- Tokens armazenados criptografados com AES-256-GCM no banco local
- Proteção de rotas (`/dashboard`, `/settings`, `/api/*`) via `src/proxy.ts` + verificação no banco
- Parser de e-mails MIME (`src/lib/parser.ts`) com limpeza de HTML, citações, assinaturas e truncamento
- Pré-triagem determinística (`src/lib/rules.ts`) para promoções, redes sociais, newsletters, notificações e listas VIP/Ignorar
- Integração com **Gemini API** (`gemini-2.5-flash`, saída JSON estruturada) para classificação de importância, resumo por e-mail, extração de ações/prazos e resumo geral (`/api/digest`)
- Painel priorizado com card "O que importa agora", contadores, "Ações e prazos" e seção de baixa importância recolhida por padrão
- Integração com **Slack (Block Kit)**: vincule via Incoming Webhook (funciona direto em `localhost`) ou OAuth 2.0 e envie o resumo geral do período ou resumos individuais de e-mails para o Slack
- Testes unitários do parser, das regras e dos blocos Slack Block Kit (`npm test`)

## Como rodar localmente

### 1. Configurar Google Cloud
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
