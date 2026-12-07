# EmailHub

Aplicação web local em **Next.js + TypeScript** que se conecta ao Gmail do usuário (somente leitura) para listar, priorizar e resumir os e-mails importantes.

Documentação completa dos requisitos e roadmap: [docs/ESPECIFICACAO.md](docs/ESPECIFICACAO.md).

## Estado atual (Sprint 1)
- Banco SQLite local configurado com Prisma (`prisma/schema.prisma`)
- Login OAuth 2.0 com Google (PKCE + escopo `gmail.readonly` obrigatório) e sessão criptografada (`iron-session`)
- Tokens armazenados criptografados com AES-256-GCM no banco local
- Proteção de rotas (`/dashboard`, `/settings`, `/api/*`) via `src/proxy.ts` + verificação no banco
- Listagem inicial dos e-mails da Caixa de Entrada (`/api/emails`) com filtro de período (`24h`, `3d`, `7d`) e link para abrir no Gmail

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
