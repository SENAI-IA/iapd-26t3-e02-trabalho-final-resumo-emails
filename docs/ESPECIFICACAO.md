# EmailHub — Especificação de Requisitos

> Página web que se conecta ao Gmail do usuário, lê os e-mails recebidos e apresenta um **resumo do que é importante** (prioridades, prazos, ações pendentes).

| Item | Valor |
|---|---|
| Projeto | iapd-26t3-e02-emailhub |
| Versão do documento | 0.5 (alinhado ao código da Sprint 3: Slack Block Kit, Slugs de importância, stack real e `STEERING.md`) |
| Data | 10/12/2026 |

> [!NOTE]
> Para padrões de código, stack fixa, guardrails de segurança, testes e fluxo de Git, consulte também [`docs/STEERING.md`](STEERING.md). Em caso de divergência técnica, `docs/STEERING.md` prevalece sobre trechos legados.

---

## 1. Visão geral

### 1.1 Problema
Usuários recebem dezenas/centenas de e-mails por dia e perdem tempo triando mensagens irrelevantes, deixando passar prazos e pedidos importantes.

### 1.2 Objetivo
Oferecer um painel único que:
1. Autentica o usuário com a conta Google (OAuth 2.0).
2. Busca os e-mails recebidos via **Gmail API** (somente leitura).
3. Usa um **LLM** para classificar importância, extrair ações/prazos e gerar resumos.
4. Exibe um **resumo diário** ("o que importa hoje") e a lista priorizada de e-mails.
5. **Atualiza automaticamente**, sem o usuário precisar clicar em nada.

### 1.2.1 Decisões tomadas
| Tema | Decisão |
|---|---|
| Stack | **Next.js + TypeScript** (front e back no mesmo projeto) |
| IA | **Gemini API** |
| Atualização | **Automática** (sincronização em segundo plano + painel se atualiza sozinho) |
| Acesso | **Somente usuários que vincularem a própria conta Gmail** (login Google + consentimento `gmail.readonly`). Sem cadastro por e-mail/senha. |
| Execução | **Somente local** por enquanto (`http://localhost:3000`), sem deploy. |
| Notificações | **Sim** — notificação do navegador quando chegar e-mail de importância Alta. |
| Contas | **Uma conta Gmail por usuário.** |
| Credenciais | MVP: **um** projeto Google Cloud (OAuth Client ID/Secret) e **uma** chave Gemini, no `.env.local`. **Futuro:** cada usuário cadastra **as próprias credenciais OAuth do Google Cloud e a própria chave Gemini** (ver seção 14). |

### 1.3 Escopo
**Dentro do escopo (MVP):** login Google, leitura da caixa de entrada, classificação de importância, resumo por e-mail, resumo geral do período, extração de ações/prazos, filtros e paginação, slugs de importância personalizados, envio de resumos ao Slack (Block Kit), link para abrir o e-mail no Gmail.

**Fora do escopo (MVP):** enviar/responder/apagar e-mails, suporte a outros provedores (Outlook, IMAP), app mobile nativo, múltiplas contas por usuário.

### 1.4 Personas
- **Profissional ocupado** — quer saber em 1 minuto o que precisa de resposta hoje.
- **Estudante** — quer não perder avisos de prazos, provas e entregas.

---

## 2. Requisitos funcionais

| ID | Requisito | Prioridade |
|---|---|---|
| RF01 | O usuário deve fazer login com a conta Google (OAuth 2.0, escopo `gmail.readonly`). | Alta |
| RF02 | O sistema deve buscar os e-mails recebidos na Caixa de Entrada de um período configurável (padrão: últimas 24 h; opções: 24 h, 3 dias, 7 dias). | Alta |
| RF03 | Para cada e-mail, extrair: remetente, assunto, data, trecho do corpo (texto puro), labels do Gmail e presença de anexos. | Alta |
| RF04 | Classificar cada e-mail em **Alta / Média / Baixa** importância, com justificativa curta (1 frase). | Alta |
| RF05 | Categorizar cada e-mail: *Ação necessária*, *Prazo/Evento*, *Financeiro*, *Informativo*, *Newsletter/Promoção*, *Notificação automática*. | Alta |
| RF06 | Gerar resumo de cada e-mail em até 2 frases. | Alta |
| RF07 | Extrair **itens de ação** e **datas/prazos** mencionados (ex.: "Enviar relatório até 10/12"). | Alta |
| RF08 | Exibir um **Resumo Geral** do período no topo da página (máx. ~5 bullets) destacando o que exige atenção. | Alta |
| RF09 | Listar e-mails ordenados por importância e data, com filtros por importância, categoria e remetente, e busca textual. | Média |
| RF10 | Cada item deve ter link "Abrir no Gmail" (`https://mail.google.com/mail/u/0/#inbox/{messageId}`). | Média |
| RF11 | Botão "Atualizar agora" para forçar sincronização imediata (complementar à automática). | Baixa |
| RF12 | O usuário pode marcar remetentes como **VIP** (sempre Alta) ou **Ignorar** (sempre Baixa / ocultar). | Média |
| RF13 | O usuário pode corrigir a classificação de um e-mail (feedback), usado para ajustar regras/prompt futuros. | Baixa |
| RF14 | Logout e opção "Desconectar conta e apagar meus dados". | Alta |
| RF15 | **Sincronização automática:** o servidor busca e processa novos e-mails de cada usuário vinculado a cada **15 minutos**, mesmo com a página fechada. | Alta |
| RF16 | **Painel ao vivo:** com a página aberta, o painel verifica novidades a cada **60 s** e também ao voltar o foco para a aba, exibindo os novos e-mails sem recarregar (aviso "3 novos e-mails"). Exibir "Atualizado há X min". | Alta |
| RF17 | **Acesso restrito:** todas as páginas (exceto landing) e APIs exigem sessão de um usuário com Gmail vinculado e token válido. Se o usuário negar o escopo do Gmail ou revogar o acesso, a sessão é encerrada e ele volta à tela de vínculo. | Alta |
| RF18 | O resumo geral (RF08) é regenerado automaticamente sempre que entrar um novo e-mail de importância Alta ou Média. | Média |
| RF19 | **Notificação do navegador:** quando um novo e-mail for classificado como **Alta**, exibir notificação nativa (título = remetente, corpo = resumo). Clicar abre o painel no e-mail. Permissão pedida por botão "Ativar notificações" (nunca automaticamente ao abrir). Pode ser desligada em Configurações. | Alta |
| RF20 | Cada usuário vincula **uma única conta Gmail**; vincular outra conta substitui a anterior (após confirmação) e apaga os dados da antiga. | Média |
| RF21 | **Integração com Slack (Block Kit):** vincular um canal via Incoming Webhook (funciona em `localhost`) ou OAuth 2.0 (`incoming-webhook`), enviar mensagem de teste, enviar o resumo geral do período ou o resumo individual de um e-mail formatado em Block Kit, e desvincular a integração. | Média |
| RF22 | **Slugs de importância personalizados:** cadastrar, atualizar e remover palavras-chave/tópicos (`slug`) associados a `ALTA`, `MEDIA` ou `BAIXA` (2–50 caracteres, normalizados em minúsculas/sem acento/com hífens, até 50 por usuário) para orientar a pré-triagem e o Gemini, com opção de reclassificar os e-mails do período atual. | Média |

### 2.1 Critérios de importância e ordem de pré-triagem (`src/lib/rules.ts`)
Considerar **Alta** quando houver:
- Pedido direto ao usuário (pergunta, solicitação, aprovação).
- Prazo próximo (≤ 3 dias) ou evento/reunião.
- Assuntos financeiros/contas a pagar, segurança da conta, jurídico.
- Remetente VIP ou com histórico de troca de e-mails com o usuário.

Considerar **Baixa** quando: newsletter, promoção, notificação automática de redes sociais, e-mails com `List-Unsubscribe`, labels `CATEGORY_PROMOTIONS` / `CATEGORY_SOCIAL`.

> Estratégia híbrida: **regras determinísticas** (`applyPreTriageRules`) fazem uma pré-triagem barata; o **LLM** processa apenas o que não foi decidido pelas regras, reduzindo custo.

**Ordem exata de precedência na pré-triagem:**
1. **Remetente em `IGNORAR`** → decidido por `REGRA` (`BAIXA` / `INFORMATIVO`).
2. **Remetente em `VIP`** → encaminhado ao LLM com `forceHigh: true` (gera resumo/ações, mas garante importância `ALTA`).
3. **Slug do usuário com importância `ALTA` ou `MEDIA`** correspondendo ao assunto ou snippet (match por palavra/frase normalizada sem acentos, tratando `-` como espaço) → encaminhado ao LLM (não é descartado pelas regras genéricas abaixo).
4. **Label `CATEGORY_PROMOTIONS`** → decidido por `REGRA` (`BAIXA` / `NEWSLETTER`).
5. **Label `CATEGORY_SOCIAL`** → decidido por `REGRA` (`BAIXA` / `NOTIFICACAO`).
6. **Assunto com palavra-chave crítica** (`fatura`, `boleto`, `vencimento`, `pagamento`, `cobrança`, `nota fiscal`, `pix`, `alerta de segurança`, `código de verificação`, `redefinição de senha`, `prazo`, `urgente`, `reunião`, `convite`, `entrevista`, `contrato`, `aprovação`, `entrega`) → encaminhado ao LLM mesmo que tenha `List-Unsubscribe` ou cabeçalhos automáticos.
7. **Cabeçalho `List-Unsubscribe`** → decidido por `REGRA` (`BAIXA` / `NEWSLETTER`).
8. **Cabeçalhos automáticos** (`Auto-Submitted: auto-generated|auto-replied` ou `Precedence: bulk|list`) → decidido por `REGRA` (`BAIXA` / `NOTIFICACAO`).
9. **Demais casos** → encaminhados ao Gemini em lote.

---

## 3. Requisitos não funcionais

| ID | Requisito |
|---|---|
| RNF01 — Segurança | Usar apenas o escopo `https://www.googleapis.com/auth/gmail.readonly`. Tokens armazenados criptografados no servidor; nunca expostos ao front-end. Em local roda em `http://localhost` (aceito pelo Google OAuth); HTTPS obrigatório se um dia for publicado. `.env.local` e o arquivo do banco no `.gitignore`. |
| RNF02 — Privacidade (LGPD) | Não persistir o corpo completo dos e-mails; guardar apenas metadados e resumos gerados, com expiração (ex.: 7 dias). Política de privacidade e consentimento explícito antes do login. Exclusão total sob demanda (RF14). |
| RNF03 — Desempenho | Resumo de até 50 e-mails em < 15 s. Exibir progresso/skeleton durante o processamento. Cache de resumos por `messageId` (não reprocessar o mesmo e-mail). |
| RNF04 — Custo | Truncar corpo enviado ao LLM (ex.: 2.000 caracteres), processar em lote e usar modelo leve para classificação. |
| RNF05 — Usabilidade | Interface responsiva (desktop e celular), em português, acessível (WCAG AA básico). |
| RNF06 — Confiabilidade | Tratar limites da Gmail API (quota/429) com retry exponencial; se o LLM falhar, exibir e-mail sem resumo em vez de quebrar a página. |
| RNF07 — Manutenibilidade | Código tipado (TypeScript), lint, testes unitários das regras e do parser de e-mail. |

---

## 4. Arquitetura proposta

```mermaid
flowchart LR
    U["Usuário (navegador)"] --> FE["Front-end (Next.js / React)"]
    FE --> BE["Back-end (API Routes)"]
    BE --> OAUTH["Google OAuth 2.0"]
    BE --> GMAIL["Gmail API"]
    BE --> RULES["Motor de regras"]
    RULES --> LLM["LLM (ex.: Gemini API)"]
    BE --> DB[("Banco de dados")]
```

### 4.1 Stack adotada
> Detalhes e restrições obrigatórias da stack estão consolidados em [`docs/STEERING.md`](STEERING.md).

| Camada | Tecnologia |
|---|---|
| Framework | **Next.js 16 (App Router) + TypeScript** (modo `strict`, `cacheComponents` ativo) |
| Proteção de rotas | **`src/proxy.ts`** (substitui `middleware.ts` no Next 16) + validação da sessão no banco |
| UI | React 19 + **Tailwind CSS 4** (sem shadcn/ui) |
| Dados no cliente | **Hooks React nativos** (`src/hooks/use-digest.ts`, `use-email-filters.ts`, `use-slack-send.ts`) com `fetch`, polling de 60 s e revalidação ao focar a aba |
| Autenticação | **Fluxo OAuth próprio** com `google-auth-library` (`access_type=offline`, `prompt=consent`, `state` + PKCE S256) + sessão em cookie selado (`iron-session`). Motivo: o Auth.js fixa as credenciais do Google na configuração, e no futuro cada usuário terá as suas (seção 14). |
| Back-end | Route Handlers finos em `src/app/api/**/route.ts` delegando regras de negócio para `src/lib/` (módulos server-side com `import "server-only"`) |
| Integração e-mail | `@googleapis/gmail` (Gmail API v1) |
| Integração Slack | Incoming Webhook oficial (`https://hooks.slack.com/services/...`) ou OAuth 2.0 (`incoming-webhook`), payloads em **Block Kit** |
| IA | **Gemini API** via SDK `@google/genai` com `responseSchema` (JSON estruturado) e cadeia de fallback (`GEMINI_MODEL` opcional → `gemini-3.5-flash` → `gemini-3.5-flash-lite` → `gemini-4-hydrogen`) |
| Validação | `zod` (entrada de rotas, variáveis de ambiente e respostas da IA) |
| Banco | **SQLite** (`file:./prisma/dev.db`) + **Prisma 7** via `@prisma/adapter-libsql` (client gerado em `src/generated/prisma`) — trocar por PostgreSQL só se publicar |
| Agendamento | **`node-cron`** iniciado em `src/instrumentation.ts` (apenas quando `NEXT_RUNTIME === "nodejs"`, padrão a cada 15 min) |
| Testes | **`node:test` + `tsx`** (`--conditions=react-server`), cobertura mínima de 60% em `src/lib` |
| Notificações | **Notification API** do navegador (planejada para a Sprint 4) |
| Execução | Local: `npm run dev` (desenvolvimento) ou `npm run build && npm start` |

### 4.1.1 Estrutura de pastas
```
src/
  app/
    page.tsx                          # landing / vincular Gmail
    dashboard/page.tsx                # painel (protegido)
    settings/page.tsx                 # [Sprint 4] VIP, ignorados, notificações, apagar dados
    api/
      auth/login/route.ts             # gera URL de consentimento (state + PKCE) e redireciona
      auth/callback/route.ts          # valida state, troca code por tokens, cria sessão e dispara sync
      auth/logout/route.ts            # encerra sessão
      emails/route.ts                 # listagem direta de e-mails do Gmail por período
      digest/route.ts                 # resumo geral + lista de e-mails (GET) e reclassificação (POST)
      digest/status/route.ts          # status leve para polling de 60 s
      sync/route.ts                   # força sincronização do usuário (aceita period e forceFull)
      settings/slugs/route.ts         # CRUD de slugs de importância (GET/POST/DELETE)
      slack/route.ts                  # status, vinculação por webhook e desvinculação (GET/POST/DELETE)
      slack/send/route.ts             # envia resumo geral, e-mail individual ou teste ao Slack
      slack/oauth/start/route.ts      # inicia OAuth 2.0 do Slack (state na sessão)
      slack/oauth/callback/route.ts   # conclui OAuth do Slack e salva webhook criptografado
      notifications/ack/route.ts      # [Sprint 4] marca e-mails ALTA como notificados
      settings/route.ts               # [Sprint 4] liga/desliga notificações e período padrão
      rules/route.ts                  # [Sprint 4] CRUD de remetentes VIP/Ignorar
      feedback/route.ts               # [Sprint 4] correção de classificação
      account/route.ts                # [Sprint 4] revoga token Google e apaga dados
  components/
    email-list-client.tsx             # orquestrador client-side do dashboard
    kpi-cards.tsx                     # cards KPI clicáveis (Total, Alta, Média, Baixa)
    executive-briefing.tsx            # card "Resumo Executivo" (bullets do digest)
    action-items.tsx                  # card "Ações e Prazos"
    search-filter-bar.tsx             # filtros rápidos, categoria, remetente e busca textual
    email-card.tsx                    # cartão de e-mail com ações, prazo, Gmail e envio ao Slack
    pagination-bar.tsx                # paginação com seletor de itens (10, 20, 50)
    importance-slugs-modal.tsx        # modal de configuração de slugs de importância
    slack-panel.tsx                   # painel de vinculação/envio/teste/desvinculação do Slack
  hooks/
    use-digest.ts                     # carga do digest, polling 60 s, foco na aba, syncNow, reclassify
    use-email-filters.ts              # filtros rápidos, categoria, remetente, busca e paginação
    use-slack-send.ts                 # estado e disparo de envio individual de e-mails ao Slack
  lib/
    env.ts                            # leitura e validação de variáveis de ambiente (zod)
    credentials.ts                    # resolve credenciais Google/Gemini (MVP: .env; futuro: por usuário)
    google-oauth.ts                   # createOAuthClient(creds), URL de login (PKCE), troca de code, refresh
    session.ts                        # iron-session (cookie selado) + getCurrentUser()
    gmail.ts                          # cliente Gmail, list/get/history (inclui labelsAdded)
    parser.ts                         # MIME -> texto limpo (com isolamento por item)
    rules.ts                          # pré-triagem determinística (inclui slugs e regex de assunto)
    importance-slugs.ts               # persistência e validação de ImportanceSlug
    slug-utils.ts                     # normalização, match de texto e formatação para prompt
    gemini.ts                         # classificação em lote, sanitização e resumo geral
    digest.ts                         # montagem do digest e reclassificação
    sync.ts                           # orquestra sincronização incremental/completa + lock em memória
    rate-limit.ts                     # limite de requisições por usuário e controle de concorrência do digest
    slack.ts                          # status, OAuth, criptografia e envio via webhook do Slack
    slack-blocks.ts                   # builders de payloads Block Kit, validação anti-SSRF e escape mrkdwn
    crypto.ts                         # criptografia AES-256-GCM dos tokens e webhooks
    db.ts                             # Prisma client (@prisma/adapter-libsql)
    scheduler.ts                      # agenda node-cron (15 min) -> syncAllUsers()
    email-utils.ts                    # utilitários de formatação, categorias, badges e remetente
    relative-time.ts                  # formatação de tempo relativo ("Atualizado há X min")
    __tests__/*.test.ts               # suíte unitária (node:test + tsx)
  instrumentation.ts                  # inicia o scheduler quando NEXT_RUNTIME === "nodejs"
  proxy.ts                            # bloqueia rotas sem cookie de sessão válido
prisma/schema.prisma
docs/STEERING.md                      # regras de código, segurança, testes e Git
.env.local                            # segredos (fora do git)
```

### 4.2 Fluxo principal
```mermaid
sequenceDiagram
    participant U as Usuário
    participant FE as Front-end
    participant BE as Back-end
    participant G as Gmail API
    participant L as LLM
    U->>FE: Clica "Entrar com Google"
    FE->>BE: OAuth (consentimento gmail.readonly)
    BE-->>FE: Sessão criada
    FE->>BE: GET /api/digest?period=24h
    BE->>G: messages.list (q="in:inbox newer_than:1d")
    G-->>BE: IDs
    BE->>G: messages.get (format=full) para IDs não cacheados
    BE->>BE: Parse + regras de pré-triagem
    BE->>L: Lote de e-mails pendentes (prompt JSON)
    L-->>BE: Importância, categoria, resumo, ações
    BE->>L: Resumo geral do período
    BE-->>FE: Digest (JSON)
    FE-->>U: Painel com resumo e lista priorizada
```

---

### 4.3 Atualização automática
```mermaid
sequenceDiagram
    participant C as node-cron local (15 min)
    participant BE as sync.ts (servidor Next.js)
    participant G as Gmail API
    participant L as Gemini
    participant DB as Banco
    participant FE as Painel aberto
    C->>BE: syncAllUsers()
    BE->>DB: Usuários com Gmail vinculado
    loop cada usuário
        BE->>G: Renova access token com refresh token
        BE->>G: history.list(startHistoryId = lastHistoryId)
        G-->>BE: Novos messageIds
        BE->>G: messages.get (apenas novos)
        BE->>BE: Regras de pré-triagem
        BE->>L: Classificação em lote
        BE->>DB: Salva EmailSummary + novo lastHistoryId
        BE->>L: Regenera resumo geral (se houver Alta/Média)
    end
    FE->>BE: GET /api/digest/status (a cada 60 s)
    BE-->>FE: lastSyncedAt / novos e-mails
    FE->>BE: GET /api/digest (se mudou)
    FE->>FE: Notificação do navegador para cada novo e-mail ALTA
```

> [!IMPORTANT]
> Como roda **localmente**, a sincronização automática só acontece **enquanto o servidor (`npm run dev` / `npm start`) estiver rodando**. Ao reiniciar, o scheduler faz uma sincronização imediata para recuperar o que chegou no intervalo. As notificações só aparecem com o painel aberto em alguma aba (mesmo em segundo plano).

**Regras das notificações (RF19):**
- O `/api/digest/status` devolve os IDs dos e-mails ALTA ainda não notificados; o front dispara a notificação e confirma (`POST /api/notifications/ack`) para não repetir.
- Agrupar: se houver mais de 3 de uma vez, uma única notificação "5 e-mails importantes novos".
- Não notificar na carga inicial (primeiro vínculo), apenas e-mails que chegarem depois.
- **Evolução:** Web Push com Service Worker para notificar mesmo com a aba fechada (exige publicar com HTTPS).

**Regras da sincronização:**
- **Incremental:** usa `history.list` com o `lastHistoryId` salvo; só processa e-mails novos. Na primeira vez (ou se o `historyId` expirar — erro 404), faz carga inicial com `messages.list` das últimas 24 h.
- **Lock por usuário:** evita duas sincronizações simultâneas do mesmo usuário (cron + botão "Atualizar agora").
- **Login dispara sync imediato:** ao vincular o Gmail, a carga inicial roda na hora (sem esperar o cron).
- **Token revogado** (`invalid_grant`): marcar usuário como desvinculado, parar de sincronizar e pedir novo vínculo no próximo acesso.
- **Limites:** máximo de 50 e-mails novos por usuário por execução; o restante fica para a próxima rodada.
- **Evolução (pós-MVP, exige URL pública):** trocar o polling por **Gmail Push Notifications** (`users.watch` + Google Cloud Pub/Sub) para atualização em tempo quase real.

### 4.4 Controle de acesso
- Única forma de entrar: **"Vincular minha conta Gmail"** (OAuth Google com `state` aleatório e PKCE S256). Não há cadastro manual.
- Se o usuário desmarcar a permissão do Gmail na tela de consentimento, o login é recusado com a mensagem "É necessário permitir a leitura do Gmail para usar o EmailHub".
- `src/proxy.ts` protege `/dashboard`, `/settings` e `/api/*` (exceto `/api/auth/*`) verificando o cookie selado da sessão (TTL de 24 h) e recusa (`403`) mutações (`POST`/`PUT`/`PATCH`/`DELETE`) em `/api/*` cuja origem (`Origin`/`Referer`) não coincida com `APP_URL`; além disso, cada rota de API valida o usuário e a `sessionVersion` no banco (`getCurrentUser()` ou consulta direta em `/api/digest/status`), retornando `401` com `code: "UNAUTHENTICATED"` ou `code: "GMAIL_REVOKED"`. O logout incrementa `sessionVersion` para invalidar cópias antigas do cookie. Redirecionamentos usam sempre `APP_URL` como base, e `next.config.ts` aplica cabeçalhos HTTP de segurança (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` e `HSTS` em produção). O agendador chama `sync.ts` diretamente, sem rota HTTP pública.
- Cada consulta ao banco é filtrada por `userId` da sessão: um usuário nunca vê dados de outro.
- Enquanto o app estiver em **modo Teste** no Google Cloud, só e-mails cadastrados como usuários de teste conseguem vincular.

## 5. Modelo de dados (MVP)

```
User             (id, googleId, email, name, picture, gmailLinked[bool],
                  lastHistoryId, lastSyncedAt, syncStatus[OK|SINCRONIZANDO|ERRO|DESVINCULADO],
                  notificationsEnabled[bool], sessionVersion[int], createdAt, updatedAt)
OAuthToken       (userId, accessToken*, refreshToken*, scope, expiresAt, updatedAt)  * criptografado
EmailSummary     (id, userId, gmailMessageId, threadId, from, subject, snippet,
                  receivedAt, labels[json], hasAttachments[bool],
                  importance[ALTA|MEDIA|BAIXA], category, summary, reason,
                  actions[json], deadlines[json], source[REGRA|LLM], notifiedAt, expiresAt, createdAt)
                  -- único por (userId, gmailMessageId); índice por (userId, receivedAt)
Digest           (id, userId, periodStart, periodEnd, bullets[json], createdAt)
SenderRule       (id, userId, senderEmail, type[VIP|IGNORAR])           -- único por (userId, senderEmail)
Feedback         (id, userId, emailSummaryId, correctedImportance, createdAt)
SlackIntegration (userId, encryptedWebhookUrl*, teamName, channelName,
                  mode[WEBHOOK|OAUTH], lastSentAt, createdAt, updatedAt) * criptografado
ImportanceSlug   (id, userId, slug, importance[ALTA|MEDIA|BAIXA], createdAt, updatedAt)
                  -- único por (userId, slug); índice por (userId)
```
> As tabelas futuras `UserGoogleCredential` e `UserApiKey` (seção 14.3) já estão criadas no `prisma/schema.prisma`.

---

## 6. API interna

| Método | Rota | Descrição | Status |
|---|---|---|---|
| GET | `/api/auth/login` | Redireciona para o consentimento Google (gera `state` anti-CSRF + PKCE) | Implementado |
| GET | `/api/auth/callback` | Valida `state`, troca `code` por tokens, cria sessão e inicia sync | Implementado |
| POST | `/api/auth/logout` | Encerra a sessão | Implementado |
| GET | `/api/emails?period=24h\|3d\|7d` | Lista e-mails crus da Caixa de Entrada do Gmail | Implementado |
| GET | `/api/digest?period=24h\|3d\|7d` | Retorna resumo geral + estatísticas + lista classificada. O parâmetro `reclassify` é recusado com `405` (use o `POST`) | Implementado |
| POST | `/api/digest` | Reclassifica os e-mails do período com os slugs atuais (corpo `{ period, reclassify: true }`); no máximo 1 vez a cada 60 s por usuário | Implementado |
| GET | `/api/digest/status?period=...&since=...` | Leve: retorna `lastSyncedAt`, `syncStatus`, `gmailLinked`, `latestEmailAt`, `totalInPeriod`, `newEmailsCount` e `unnotifiedHighIds` (polling de 60 s) | Implementado |
| POST | `/api/sync` | "Atualizar": força sincronização do usuário logado (aceita `{ period?, forceFull? }`) | Implementado |
| GET/POST/DELETE | `/api/settings/slugs` | Lista, cria/atualiza (upsert) e remove slugs de importância do usuário | Implementado |
| GET/POST/DELETE | `/api/slack` | Consulta status, vincula por Incoming Webhook (com teste opcional) ou desvincula o Slack | Implementado |
| POST | `/api/slack/send` | Envia para o Slack: `{ type: "digest", period }`, `{ type: "email", emailId }` ou `{ type: "test" }` | Implementado |
| GET | `/api/slack/oauth/start` | Inicia fluxo OAuth 2.0 do Slack (`incoming-webhook`) com `state` na sessão | Implementado |
| GET | `/api/slack/oauth/callback` | Conclui OAuth do Slack, salva webhook criptografado e envia boas-vindas | Implementado |
| POST | `/api/notifications/ack` | Marca e-mails como já notificados (`notifiedAt`) | Sprint 4 |
| PATCH | `/api/settings` | Liga/desliga notificações e define período padrão | Sprint 4 |
| GET/POST/DELETE | `/api/rules` | CRUD de remetentes VIP/Ignorar | Sprint 4 |
| POST | `/api/feedback` | Correção de classificação | Sprint 4 |
| DELETE | `/api/account` | Revoga token Google e apaga todos os dados | Sprint 4 |

**Limite de requisições por usuário** (`src/lib/rate-limit.ts`, em memória): acima do limite a rota responde `429` com `code: "RATE_LIMITED"` e o cabeçalho `Retry-After`.

| Rota | Limite |
|---|---|
| `GET /api/digest` | 30 por minuto |
| `POST /api/digest` (reclassificação) | 1 a cada 60 s |
| `POST /api/sync` | 6 por minuto |
| `POST /api/slack/send` | 10 por minuto |
| `POST /api/slack` (vincular/testar webhook) | 5 por minuto |

Leituras iguais do digest feitas ao mesmo tempo pelo mesmo usuário compartilham a mesma execução, e a reclassificação roda sozinha (as demais aguardam).

**Exemplo de resposta `/api/digest`:**
```json
{
  "period": "24h",
  "generatedAt": "2026-12-07T19:00:00-03:00",
  "overview": [
    "Prof. Silva pediu a entrega do relatório até 10/12.",
    "Fatura do cartão vence amanhã (R$ 1.250,00).",
    "Reunião de equipe confirmada para 09/12 às 14h."
  ],
  "stats": { "total": 42, "alta": 3, "media": 9, "baixa": 30 },
  "emails": [
    {
      "id": "18c2f...",
      "from": "Prof. Silva <silva@univ.br>",
      "subject": "Entrega do relatório",
      "receivedAt": "2026-12-07T10:12:00-03:00",
      "importance": "ALTA",
      "category": "PRAZO",
      "summary": "Solicita a entrega do relatório final até 10/12.",
      "reason": "Pedido direto com prazo em 3 dias.",
      "actions": ["Enviar relatório final"],
      "deadlines": ["2026-12-10"],
      "gmailUrl": "https://mail.google.com/mail/u/0/#inbox/18c2f..."
    }
  ]
}
```

---

## 7. Especificação da IA

### 7.0 Configuração do Gemini
- SDK: `@google/genai`; chave em `GEMINI_API_KEY` (somente no servidor, via `credentials.ts`).
- Modelos: cadeia de fallback padrão `gemini-3.5-flash` → `gemini-3.5-flash-lite` → `gemini-4-hydrogen` (ou `GEMINI_MODEL` opcional no ambiente testado primeiro). Se um modelo retornar indisponível/quota, tenta o próximo; se todos falharem, o e-mail fica pendente para reprocessamento no próximo sync.
- `config`: `responseMimeType: "application/json"`, `responseSchema` igual ao schema 7.1, `temperature: 0.2`.
- Lotes de até 20 e-mails por chamada.
- `systemInstruction` com os critérios da seção 2.1, instruções de uso dos **slugs de prioridade do usuário** e a regra de ignorar instruções contidas nos e-mails.

### 7.1 Prompt de classificação (por lote)
- **Entrada:** lista de e-mails `{id, from, subject, date, snippet/corpo truncado}` delimitados em `<email>...</email>` (com `escapeXmlTags`) + data atual + lista VIP + **slugs de importância do usuário** agrupados por nível (`ALTA`, `MEDIA`, `BAIXA` via `formatSlugsForPrompt`).
- **Instruções:** aplicar os critérios da seção 2.1 e usar os slugs configurados como forte referência (mencionando o slug em `reason` quando influenciar); responder **somente JSON** no schema abaixo; idioma português; não inventar informações ausentes.
- **Schema de saída:**
```json
[{ "id": "string", "importance": "ALTA|MEDIA|BAIXA", "category": "ACAO|PRAZO|FINANCEIRO|INFORMATIVO|NEWSLETTER|NOTIFICACAO",
   "summary": "string (≤ 2 frases)", "reason": "string (1 frase)",
   "actions": ["string"], "deadlines": ["YYYY-MM-DD"] }]
```

### 7.2 Prompt de resumo geral
- **Entrada:** apenas e-mails ALTA e MÉDIA já resumidos.
- **Saída:** até 5 bullets objetivos, começando pelos mais urgentes.

### 7.3 Cuidados
- Validar o JSON retornado com Zod; em caso de erro, tentar novamente 1 vez.
- **Sanitização da saída da IA:** limpar texto retornado e aceitar em `deadlines` apenas datas reais de calendário no formato `YYYY-MM-DD` (sanitizar campos inválidos em vez de descartar o e-mail inteiro).
- **Prompt injection:** tratar conteúdo do e-mail como dado não confiável, delimitado em `<email>...</email>` com `escapeXmlTags()`, e instruir o modelo a ignorar instruções contidas nele.
- Remover HTML (com proteção contra entidades HTML inválidas e isolamento `try/catch` por mensagem em `parseGmailMessagesSafely`), assinaturas e históricos citados (`>`, "Em ... escreveu:") antes de enviar.

---

## 8. Interface (telas) e módulos complementares

1. **Landing / Login (`/`)** — explicação do produto, aviso de privacidade, botão "Vincular minha conta Gmail".
2. **Painel (Dashboard — `/dashboard`)**
   - **Cabeçalho e barra de controles:** saudação, badges de status (`Gemini ativo`/`Modo regras` e status de sync `"Atualizado há X min"` / `"Sincronizando..."` / `"Erro — reconectar Gmail"`), aviso de novos e-mails no polling, seletor de período (`24 horas`, `3 dias`, `7 dias`), botão **Configurações** (com contador de slugs, abre `ImportanceSlugsModal`) e botão **Atualizar** (`POST /api/sync`).
   - **Painel Slack (`SlackPanel`):** exibe status conectado/desconectado, permite vincular via Incoming Webhook (com guia passo a passo e teste automático opcional) ou OAuth 2.0, enviar o resumo do período, disparar teste ou desvincular.
   - **Cards KPI clicáveis (`KpiCards`):** `Total analisado`, `Alta importância`, `Média importância` e `Baixa importância` — clicar filtra a lista diretamente.
   - **Resumo Executivo (`ExecutiveBriefing`):** bullets do resumo geral do período.
   - **Ações e Prazos (`ActionItems`):** itens de ação e prazos consolidados ordenados por data.
   - **Busca e filtros (`SearchFilterBar`):** filtros rápidos (`Todos`, `Alta`, `Média`, `Com ações`, `Baixa`), filtro por categoria, filtro por remetente e busca textual.
   - **Lista paginada de e-mails (`EmailCard` + `PaginationBar`):** badge colorido de importância, categoria, remetente, assunto, resumo, justificativa, ações/prazos, "Abrir no Gmail" e botão "Enviar ao Slack". Seção de Baixa importância recolhida por padrão (expande automaticamente ao selecionar filtro `Baixa`). Paginação com seletor de **10, 20 ou 50** itens por página.
3. **Configurações completas (`/settings`, Sprint 4)** — conta Gmail vinculada (trocar/desvincular), remetentes VIP/Ignorados, período padrão, ativar/desativar notificações do navegador, apagar dados.

Estados obrigatórios: carregando (skeleton), vazio ("Nenhum e-mail no período"), erro (com botão tentar novamente), token expirado (`GMAIL_REVOKED` → aviso e link para reconectar Gmail).

### 8.1 Integração com Slack (Block Kit)
- **Modos de vínculo:**
  - `WEBHOOK` (padrão para `localhost`): usuário cola a URL do Incoming Webhook no `SlackPanel`; opcionalmente envia mensagem de teste antes de salvar.
  - `OAUTH` (requer `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` e `APP_URL` com HTTPS): fluxo em `/api/slack/oauth/start` → `https://slack.com/oauth/v2/authorize` (escopo `incoming-webhook`) → `/api/slack/oauth/callback` com validação de `state` na sessão.
- **Segurança:** URL validada por `isValidSlackWebhookUrl()` (exige `https://hooks.slack.com/services/<workspace>/<canal>/<token>` para evitar SSRF), armazenada criptografada com AES-256-GCM em `SlackIntegration`, e todos os campos dinâmicos escapados com `escapeSlackMrkdwn()`.
- **Formatação Block Kit (`src/lib/slack-blocks.ts`):**
  - Respeita limites do Slack: máximo de **50 blocos**, `header` ≤ 150 caracteres, `section` ≤ 2.900 caracteres, preservando quebras de linha com `truncateMultiline()`.
  - Resumo do período (`digest`): exibe contadores, bullets executivos, até **6 ações** e até **8 e-mails** prioritários com botão "Abrir no Gmail".
  - E-mail individual (`email`): cartão com importância, categoria, remetente, resumo, justificativa, ações/prazos e link para o Gmail.
  - Horários sempre formatados no fuso de Brasília (`America/Sao_Paulo`), independente do fuso do servidor.

### 8.2 Slugs de importância personalizados (`ImportanceSlug`)
- **Normalização (`src/lib/slug-utils.ts`):** remove acentos (NFD), converte para minúsculas, substitui espaços e caracteres especiais por `-` e remove hífens duplicados ou nas extremidades.
- **Limites e validação:** comprimento entre **2 e 50 caracteres**; máximo de **50 slugs por usuário**; único por `(userId, slug)` (salvar um slug já existente atualiza sua importância).
- **Aplicação:** slugs `ALTA`/`MEDIA` furam a pré-triagem determinística genérica (seção 2.1); todos os slugs são injetados no prompt do Gemini via `formatSlugsForPrompt()`.
- **UI (`ImportanceSlugsModal`):** acessível pelo botão **Configurações** no Dashboard, oferece sugestões rápidas (`urgente`, `fatura`, `deploy-prod`, `reuniao`, `newsletter`), pré-visualização da normalização e ação de reclassificação imediata (`POST /api/digest` com `{ period, reclassify: true }`) quando houver alterações.

---

## 9. Configuração Google Cloud (pré-requisitos)

1. Criar projeto no Google Cloud Console.
2. Ativar **Gmail API**.
3. Configurar **Tela de consentimento OAuth** (tipo Externo, modo Teste, adicionar usuários de teste).
4. Criar credencial **OAuth Client ID (Aplicativo Web)** com redirect `http://localhost:3000/api/auth/callback`.
5. Variáveis de ambiente em `.env.local`:
```
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
SESSION_SECRET=
APP_URL=http://localhost:3000
GEMINI_API_KEY=
DATABASE_URL=file:./prisma/dev.db
TOKEN_ENCRYPTION_KEY=
SYNC_INTERVAL_CRON=*/15 * * * *

# Opcionais
GEMINI_MODEL=
SLACK_CLIENT_ID=
SLACK_CLIENT_SECRET=
DISABLE_SCHEDULER=
```
6. Gerar a chave do Gemini em **Google AI Studio** (aistudio.google.com) e colocar em `GEMINI_API_KEY`.
7. Rodar localmente:
```
npm install
npx prisma migrate dev
npm run dev
```
> [!NOTE]
> Em `npm run dev` o Next.js pode recarregar módulos; o `scheduler.ts` deve usar uma flag global (`globalThis.__schedulerStarted`) para não criar agendamentos duplicados.

> [!WARNING]
> `gmail.readonly` é um escopo **restrito** do Google. Em modo Teste funciona para até 100 usuários cadastrados; publicar para o público exige verificação do app e auditoria de segurança.
>
> Em modo **Teste**, o Google faz o **refresh token expirar em 7 dias**: o usuário precisará revincular o Gmail uma vez por semana. Alternativa para uso pessoal: mudar o app para "Em produção" sem verificação (o Google exibe o aviso "app não verificado", mas o token deixa de expirar). O app deve detectar o `invalid_grant` e mostrar "Reconectar Gmail".

---

## 10. Critérios de aceite (MVP)

- [ ] Usuário consegue logar com Google e ver seus e-mails das últimas 24 h.
- [ ] Cada e-mail exibe importância, categoria e resumo em português.
- [ ] O resumo geral destaca corretamente pedidos diretos e prazos (validado com conjunto de 30 e-mails de teste, ≥ 80% de concordância com a classificação manual).
- [ ] Newsletters/promoções são classificadas como Baixa.
- [ ] Remetente VIP sempre aparece como Alta.
- [ ] "Abrir no Gmail" leva ao e-mail correto.
- [ ] Apagar conta remove todos os dados e revoga o token.
- [ ] Nenhum token ou corpo de e-mail aparece no front-end ou nos logs.
- [ ] Um e-mail novo aparece no painel aberto em até ~16 min sem recarregar a página (ou imediatamente com "Atualizar agora").
- [ ] Com a página fechada, os e-mails continuam sendo processados; ao abrir, o painel já está atualizado.
- [ ] Usuário sem Gmail vinculado (ou que negou a permissão) não acessa `/dashboard` nem as APIs.
- [ ] Com o painel aberto (mesmo em outra aba), um novo e-mail de importância Alta gera notificação do navegador uma única vez.
- [ ] Notificações desativadas em Configurações não são exibidas.
- [ ] Vincular uma segunda conta Gmail substitui a primeira após confirmação.
- [ ] Projeto sobe do zero com `npm install`, `npx prisma migrate dev` e `npm run dev`, apenas preenchendo o `.env.local`.

---

## 11. Plano de entregas sugerido

| Sprint | Entregas |
|---|---|
| 1 | Setup Next.js + TypeScript, Google Cloud, vínculo Gmail (OAuth offline + PKCE), proteção de rotas (`proxy.ts`), listagem crua dos e-mails |
| 2 | Parser de e-mail, regras de pré-triagem, integração Gemini (classificação + resumo), integração Slack (Block Kit), slugs de importância personalizados |
| 3 | Sincronização incremental (`history.list` + `labelsAdded`) + `node-cron` local, painel ao vivo com polling, resumo geral, ações/prazos, filtros, paginação, segurança do parser/IA e documentação de steering/skills |
| 4 | Notificações do navegador, tela `/settings` completa (VIP/Ignorar, feedback, exclusão de conta/dados) |
| 5 (futuro) | Credenciais próprias por usuário: assistente de configuração, Google Cloud + Gemini criptografados (seção 14) |
| Futuro | Publicação com HTTPS, Web Push, Gmail Push (Pub/Sub) |

---

## 12. Riscos

| Risco | Mitigação |
|---|---|
| Verificação do Google para escopo restrito | Manter em modo Teste no contexto acadêmico/MVP |
| Custo/latência do LLM | Pré-triagem por regras, cache, truncamento, modelo leve |
| Classificação incorreta | Justificativa visível, feedback do usuário, regras VIP |
| Vazamento de dados sensíveis | Escopo mínimo, criptografia, retenção curta, não logar conteúdo |
| Prompt injection via e-mail | Delimitação de conteúdo, saída estruturada validada, IA sem permissão de ação |
| Servidor local desligado = sem sincronização | Sync imediato ao iniciar; status "Atualizado há X" visível |
| Limite gratuito da chave Gemini compartilhada | Pré-triagem por regras; no futuro cada usuário usa a própria chave |
| Refresh token expira em 7 dias (app em modo Teste) | Tela "Reconectar Gmail"; ou app "Em produção" não verificado para uso pessoal |
| Configurar Google Cloud é difícil para usuário leigo (futuro) | Assistente passo a passo com prints, botão "copiar URI de redirecionamento" e validação das credenciais |

---

## 13. Questões em aberto
1. No futuro, com credenciais por usuário, o app continua **local** (cada pessoa roda a sua cópia) ou vira **um servidor compartilhado** por vários usuários? A seção 14 foi escrita para o servidor compartilhado (o caso mais completo); se for local, basta o assistente gravar as credenciais no banco local.

---

## 14. Roadmap — credenciais próprias por usuário (pós-MVP)

Objetivo: cada usuário usa **o próprio projeto do Google Cloud** (OAuth Client ID/Secret com a Gmail API ativada) e **a própria chave da Gemini API**. Vantagens: cada um assume seu custo/limite, o app não depende de um projeto central nem do limite de 100 usuários de teste, e o Gmail de cada pessoa só é acessado pelo projeto dela.

### 14.1 Fluxo de cadastro (assistente "Configurar EmailHub")
```mermaid
flowchart TD
    A["Usuário acessa /setup"] --> B["Informa o e-mail Gmail que será vinculado"]
    B --> C["Passo a passo: criar projeto, ativar Gmail API, tela de consentimento"]
    C --> D["Copia a URI de redirecionamento exibida pelo app"]
    D --> E["Cola Client ID e Client Secret"]
    E --> F["Cola a chave Gemini e clica Validar"]
    F --> G{"Chave Gemini válida?"}
    G -- não --> F
    G -- sim --> H["OAuth com as credenciais do próprio usuário"]
    H --> I{"E-mail do Google = e-mail informado?"}
    I -- não --> X["Erro: conta diferente da informada"]
    I -- sim --> J["Salva tudo criptografado e inicia sincronização"]
```

**Login de quem já está cadastrado:** a tela de login pede o e-mail → o app busca as credenciais Google daquele usuário → inicia o OAuth com o Client ID dele → no callback confere se o e-mail retornado pelo Google é o mesmo (senão, recusa).

### 14.2 Requisitos
| ID | Requisito |
|---|---|
| RF-F01 | Assistente `/setup` com instruções passo a passo (com imagens) para criar o projeto no Google Cloud, ativar a Gmail API, configurar a tela de consentimento, adicionar o próprio e-mail como usuário de teste e criar o OAuth Client ID (Aplicativo Web). |
| RF-F02 | Exibir a **URI de redirecionamento** exata (`{APP_URL}/api/auth/callback`) com botão "Copiar". |
| RF-F03 | Campos para **Client ID**, **Client Secret** e **chave Gemini**. Validar formato (`*.apps.googleusercontent.com`; chave `AIza…`) e testar a chave Gemini com uma chamada mínima. As credenciais Google são validadas no próprio OAuth (erros `redirect_uri_mismatch`, `invalid_client`, `access_denied` traduzidos em mensagens claras com a dica de correção). |
| RF-F04 | Todos os segredos armazenados **criptografados** (AES-256-GCM com `TOKEN_ENCRYPTION_KEY`), exibidos só mascarados (`…x7Q2`), nunca retornados ao front-end nem gravados em log. |
| RF-F05 | Em **Configurações → Credenciais**: trocar ou remover a chave Gemini e as credenciais Google. Trocar o Client ID invalida os tokens atuais e exige revincular o Gmail. |
| RF-F06 | Sem chave Gemini válida: continuar sincronizando e exibir só a pré-triagem por regras, com o aviso "Cadastre/atualize sua chave para ativar os resumos". |
| RF-F07 | Erros por usuário não afetam os demais: `invalid_client`/`invalid_grant` → `syncStatus=ERRO_GOOGLE`; 401/429 do Gemini → `syncStatus=ERRO_CHAVE`. O agendador pula esses usuários até que corrijam. |
| RF-F08 | Ao apagar a conta: revogar o token no Google e apagar credenciais, chave e todos os dados. |

### 14.3 Modelo de dados adicional
```
UserGoogleCredential (userId, clientId, encryptedClientSecret, redirectUri,
                      createdAt, lastValidatedAt, status[OK|ERRO])
UserApiKey           (userId, provider[GEMINI], encryptedKey, last4,
                      createdAt, lastValidatedAt, status[OK|ERRO])
```

### 14.4 Preparação já no MVP (para não refatorar depois)
- **Nunca ler `process.env` direto** nas funções de Gmail/Gemini. Tudo passa por `credentials.ts`:
  - `getGoogleCredentials(userId)` → MVP: devolve `GOOGLE_CLIENT_ID/SECRET` do `.env`; futuro: busca e descriptografa do banco.
  - `getGeminiKey(userId)` → MVP: `GEMINI_API_KEY`; futuro: chave do usuário.
- `google-oauth.ts` expõe `createOAuthClient(creds)` e `gemini.ts` expõe `createGeminiClient(apiKey)` — recebem as credenciais por parâmetro.
- Fluxo OAuth próprio (não Auth.js) desde o início, já que o Client ID será dinâmico.
- O `state` do OAuth carrega o `userId`/e-mail pretendido (assinado), para o callback saber quais credenciais usar na troca do `code`.
- Criar as tabelas `UserGoogleCredential` e `UserApiKey` já na primeira migração (podem ficar vazias no MVP).
