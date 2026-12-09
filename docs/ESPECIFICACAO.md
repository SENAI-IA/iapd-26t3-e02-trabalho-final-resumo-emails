# EmailHub — Especificação de Requisitos

> Página web que se conecta ao Gmail do usuário, lê os e-mails recebidos e apresenta um **resumo do que é importante** (prioridades, prazos, ações pendentes).

| Item | Valor |
|---|---|
| Projeto | iapd-26t3-e02-trabalho-final-resumo-emails (cópia de iapd-26t3-e02-emailhub) |
| Versão do documento | 0.5 (envio do resumo ao Slack com prévia e confirmação) |
| Data | 09/12/2026 |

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
6. **Envia o resumo ao Slack** do usuário quando ele pedir, depois de ver a prévia e confirmar.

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
| Slack | **Incoming Webhook de cada pessoa**, sem bot. Envio **só pelo botão**, com prévia e confirmação; nada é enviado automaticamente. MVP: a URL fica no `.env.local` de quem roda o app (`SLACK_WEBHOOK_URL`); **futuro:** cada usuário cadastra a sua em Configurações (seção 14). |

### 1.3 Escopo
**Dentro do escopo (MVP):** login Google, leitura da caixa de entrada, classificação de importância, resumo por e-mail, resumo geral do período, extração de ações/prazos, filtros, link para abrir o e-mail no Gmail, envio do resumo ao Slack com prévia e confirmação.

**Fora do escopo (MVP):** enviar/responder/apagar e-mails, suporte a outros provedores (Outlook, IMAP), app mobile nativo, múltiplas contas por usuário, envio automático ou agendado ao Slack, bot do Slack (botões, comandos, respostas).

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
| RF21 | **Prévia do resumo para o Slack:** no painel, o botão "Enviar ao Slack" monta a mensagem do período selecionado e a exibe **exatamente como será enviada**, com os botões "Confirmar envio" e "Cancelar". Nada é enviado antes da confirmação. | Alta |
| RF22 | **Conteúdo da mensagem:** título com o período e a data/hora de geração; até 5 bullets do resumo geral (RF08); contadores total/alta/média/baixa; até 5 itens de ação com prazo, ordenados por data; até 10 e-mails de importância **Alta**, cada um com assunto (link "Abrir no Gmail"), remetente e resumo. E-mails de importância Média e Baixa entram só nos contadores. Sem e-mails no período, a mensagem diz "Nenhum e-mail importante no período". | Alta |
| RF23 | **Envio confirmado:** ao confirmar, o servidor envia ao Slack **o mesmo conteúdo da prévia**, numa única tentativa. A prévia vale por 10 minutos; depois disso, ou se o período mudar, é preciso gerar outra. Sucesso exibe "Resumo enviado ao Slack"; falha exibe uma mensagem curta com o motivo ("URL do webhook inválida ou removida", "Slack indisponível, tente de novo") e **nada é reenviado automaticamente**. | Alta |
| RF24 | **Destino:** a mensagem vai para o Incoming Webhook do usuário. Só são aceitas URLs `https://hooks.slack.com/services/…`. Sem URL configurada (ou com URL inválida), o botão "Enviar ao Slack" fica desabilitado com a dica "Configure o seu webhook do Slack". | Alta |

### 2.1 Critérios de importância (base para o prompt / regras)
Considerar **Alta** quando houver:
- Pedido direto ao usuário (pergunta, solicitação, aprovação).
- Prazo próximo (≤ 3 dias) ou evento/reunião.
- Assuntos financeiros/contas a pagar, segurança da conta, jurídico.
- Remetente VIP ou com histórico de troca de e-mails com o usuário.

Considerar **Baixa** quando: newsletter, promoção, notificação automática de redes sociais, e-mails com `List-Unsubscribe`, labels `CATEGORY_PROMOTIONS` / `CATEGORY_SOCIAL`.

> Estratégia híbrida: **regras determinísticas** (labels do Gmail, VIP/ignorar, headers) fazem uma pré-triagem barata; o **LLM** processa apenas o que não foi decidido pelas regras, reduzindo custo.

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
| RNF08 — Slack | A URL do webhook é um segredo: fica só no servidor, nunca vai ao front-end nem aos logs. O conteúdo enviado ao Slack não é gravado em log. A mensagem respeita os limites do Slack (até 50 blocos; até 3.000 caracteres por bloco de texto), cortando o excesso com "…". Testes unitários da montagem da mensagem, da validação da URL e do envio (com o Slack simulado, sem rede). |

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
    BE --> SLACK["Slack (Incoming Webhook)"]
```

### 4.1 Stack sugerida
| Camada | Tecnologia |
|---|---|
| Framework | **Next.js 15 (App Router) + TypeScript** (modo `strict`) |
| UI | React + Tailwind CSS + shadcn/ui |
| Dados no cliente | TanStack Query (ou SWR) com `refetchInterval: 60000` e `refetchOnWindowFocus` |
| Autenticação | **Fluxo OAuth próprio** com `google-auth-library` (`access_type=offline`, `prompt=consent` para obter **refresh token**) + sessão em cookie criptografado (`iron-session`). Motivo: o Auth.js fixa as credenciais do Google na configuração, e no futuro cada usuário terá as suas (seção 14). |
| Back-end | Route Handlers do Next.js (`app/api/**/route.ts`) + Server Actions |
| Integração e-mail | `googleapis` (Gmail API v1) |
| IA | **Gemini API** via SDK `@google/genai` — modelo `gemini-2.5-flash` com `responseSchema` (JSON estruturado) |
| Validação | Zod |
| Banco | **SQLite** (arquivo local `prisma/dev.db`) + Prisma — trocar por PostgreSQL só se publicar |
| Agendamento | **`node-cron`** iniciado em `src/instrumentation.ts` (roda dentro do próprio servidor Next.js a cada 15 min) |
| Notificações | **Notification API** do navegador, disparada pelo polling do painel |
| Slack | **Incoming Webhook** chamado com o `fetch` nativo do Node (sem SDK), mensagem em **Block Kit**. A prévia é assinada (HMAC-SHA256 com `SESSION_SECRET`) e traz o `userId`, o período e a validade; o envio só aceita uma prévia íntegra, do próprio usuário e dentro da validade |
| Execução | Local: `npm run dev` (desenvolvimento) ou `npm run build && npm start` |

### 4.1.1 Estrutura de pastas
```
src/
  app/
    page.tsx                    # landing / vincular Gmail
    dashboard/page.tsx          # painel (protegido)
    settings/page.tsx           # VIP, ignorados, apagar dados
    api/
      auth/login/route.ts         # gera URL de consentimento e redireciona
      auth/callback/route.ts      # troca code por tokens, cria sessão
      auth/logout/route.ts
      digest/route.ts
      digest/status/route.ts
      sync/route.ts
      rules/route.ts
      feedback/route.ts
      account/route.ts
      slack/preview/route.ts      # monta e assina a prévia da mensagem
      slack/send/route.ts         # confere a prévia e envia ao webhook
  lib/
    slack.ts                    # monta a mensagem (Block Kit), valida a URL, assina e envia
    credentials.ts              # resolve credenciais Google/Gemini/Slack (MVP: .env; futuro: por usuário)
    google-oauth.ts             # createOAuthClient(creds), URL de login, troca de code, refresh
    session.ts                  # iron-session (cookie criptografado)
    gmail.ts                    # cliente Gmail, list/get/history
    parser.ts                   # MIME -> texto limpo
    rules.ts                    # pré-triagem determinística
    gemini.ts                   # classificação e resumo geral
    sync.ts                     # orquestra a sincronização de um usuário
    crypto.ts                   # criptografia dos tokens
    db.ts                       # Prisma client
    scheduler.ts                # agenda node-cron (15 min) -> syncAllUsers()
  hooks/
    useDigest.ts                # polling 60 s + detecção de novos e-mails
    useNotifications.ts         # permissão e disparo de notificações
  instrumentation.ts            # inicia o scheduler quando o servidor sobe
  middleware.ts                 # bloqueia rotas sem sessão/Gmail vinculado
prisma/schema.prisma
.env.local                      # segredos (fora do git)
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
- Única forma de entrar: **"Vincular minha conta Gmail"** (OAuth Google). Não há cadastro manual.
- Se o usuário desmarcar a permissão do Gmail na tela de consentimento, o login é recusado com a mensagem "É necessário permitir a leitura do Gmail para usar o EmailHub".
- `middleware.ts` protege `/dashboard`, `/settings` e `/api/*` (exceto `/api/auth/*`). O agendador chama `sync.ts` diretamente, sem rota HTTP pública.
- Cada consulta ao banco é filtrada por `userId` da sessão: um usuário nunca vê dados de outro.
- Enquanto o app estiver em **modo Teste** no Google Cloud, só e-mails cadastrados como usuários de teste conseguem vincular.

## 5. Modelo de dados (MVP)

```
User            (id, googleId, email, name, createdAt, gmailLinked[bool],
                 lastHistoryId, lastSyncedAt, syncStatus[OK|SINCRONIZANDO|ERRO|DESVINCULADO],
                 notificationsEnabled[bool])
OAuthToken      (userId, accessToken*, refreshToken*, expiresAt)      * criptografado
EmailSummary    (id, userId, gmailMessageId, threadId, from, subject, receivedAt,
                 importance[ALTA|MEDIA|BAIXA], category, summary, reason,
                 actions[json], deadlines[json], source[REGRA|LLM], notifiedAt, expiresAt)
                 -- único por (userId, gmailMessageId)
Digest          (id, userId, periodStart, periodEnd, bullets[json], createdAt)
SenderRule      (id, userId, senderEmail, type[VIP|IGNORAR])
Feedback        (id, userId, emailSummaryId, correctedImportance, createdAt)
```

---

## 6. API interna

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/auth/login` | Redireciona para o consentimento Google (gera `state` anti-CSRF) |
| GET | `/api/auth/callback` | Recebe o `code`, valida `state`, salva tokens, cria sessão |
| POST | `/api/auth/logout` | Encerra a sessão |
| GET | `/api/digest?period=24h\|3d\|7d` | Retorna resumo geral + lista de e-mails classificados |
| GET | `/api/digest/status` | Leve: retorna `lastSyncedAt`, `syncStatus` e qtd. de novos e-mails (usado no polling de 60 s) |
| POST | `/api/sync` | "Atualizar agora": força sincronização do usuário logado |
| POST | `/api/notifications/ack` | Marca e-mails como já notificados (`notifiedAt`) |
| PATCH | `/api/settings` | Liga/desliga notificações e define período padrão |
| GET/POST/DELETE | `/api/rules` | CRUD de remetentes VIP/Ignorar |
| POST | `/api/feedback` | Correção de classificação |
| DELETE | `/api/account` | Revoga token Google e apaga todos os dados |
| POST | `/api/slack/preview` | Corpo `{ period }`. Monta a mensagem do período (RF22) e devolve `{ blocks, text, token, expiresAt }`. `409` se não houver webhook válido configurado |
| POST | `/api/slack/send` | Corpo `{ token }`. Confere assinatura, dono e validade; envia ao webhook os `blocks` da prévia (RF23). Respostas: `200` enviado; `410` prévia expirada; `400` prévia inválida; `409` sem webhook; `502` o Slack recusou ou não respondeu |

**Fluxo do envio ao Slack (RF21–RF24):**
```mermaid
sequenceDiagram
    participant U as Usuário
    participant FE as Painel
    participant BE as Back-end
    participant S as Slack (webhook)
    U->>FE: Clica "Enviar ao Slack"
    FE->>BE: POST /api/slack/preview {period}
    BE->>BE: getDigestForUser + monta Block Kit + assina
    BE-->>FE: blocks + token (10 min)
    FE-->>U: Prévia exatamente como será enviada
    U->>FE: Confirmar envio
    FE->>BE: POST /api/slack/send {token}
    BE->>BE: Confere assinatura, userId e validade
    BE->>S: POST (uma tentativa, sem retry)
    S-->>BE: 200 ou erro
    BE-->>FE: "Resumo enviado ao Slack" ou motivo da falha
```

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
- SDK: `@google/genai`; chave em `GEMINI_API_KEY` (somente no servidor).
- Modelo: `gemini-2.5-flash` para classificação e resumo geral (rápido e barato).
- `generationConfig`: `responseMimeType: "application/json"`, `responseSchema` igual ao schema 7.1, `temperature: 0.2`.
- Lotes de até 20 e-mails por chamada.
- `systemInstruction` com os critérios da seção 2.1 e a regra de ignorar instruções contidas nos e-mails.

### 7.1 Prompt de classificação (por lote)
- **Entrada:** lista de e-mails `{id, from, subject, date, snippet/corpo truncado}` + data atual + lista VIP.
- **Instruções:** aplicar os critérios da seção 2.1; responder **somente JSON** no schema abaixo; idioma português; não inventar informações ausentes.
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
- Validar o JSON retornado (ex.: Zod); em caso de erro, tentar novamente 1 vez.
- **Prompt injection:** tratar conteúdo do e-mail como dado, delimitado (ex.: `<email>...</email>`), e instruir o modelo a ignorar instruções contidas nele.
- Remover HTML, assinaturas e históricos citados (`>`, "Em ... escreveu:") antes de enviar.

---

## 8. Interface (telas)

1. **Landing / Login** — explicação do produto, aviso de privacidade, botão "Entrar com Google".
2. **Painel (Dashboard)**
   - Cabeçalho: saudação, seletor de período, botão Atualizar, avatar/menu.
   - **Card "O que importa"**: bullets do resumo geral.
   - **Contadores**: total / alta / média / baixa.
   - **Card "Ações e prazos"**: lista de itens de ação ordenada por data.
   - **Lista de e-mails**: badge colorido de importância (vermelho/amarelo/cinza), remetente, assunto, resumo, categoria, "Abrir no Gmail", menu (marcar VIP, ignorar, corrigir importância). Seção de Baixa importância recolhida por padrão.
   - Filtros e busca.
   - Botão **"Enviar ao Slack"** (desabilitado sem webhook) que abre a **prévia** da mensagem, com o aviso "Este resumo vai para o Slack configurado" e os botões "Confirmar envio" e "Cancelar".
3. **Configurações** — conta Gmail vinculada (trocar/desvincular), remetentes VIP/Ignorados, período padrão, ativar/desativar notificações, apagar dados.

No cabeçalho do painel: indicador de status da sincronização ("Atualizado há 3 min" / "Sincronizando..." / "Erro — reconectar Gmail") e botão "Ativar notificações" enquanto a permissão não tiver sido concedida.

Estados obrigatórios: carregando (skeleton), vazio ("Nenhum e-mail no período"), erro (com botão tentar novamente), token expirado (redirecionar ao login).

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
DATABASE_URL=file:./dev.db
TOKEN_ENCRYPTION_KEY=
SYNC_INTERVAL_CRON=*/15 * * * *
SLACK_WEBHOOK_URL=
```
6. Gerar a chave do Gemini em **Google AI Studio** (aistudio.google.com) e colocar em `GEMINI_API_KEY`.
   - **Opcional, para o Slack:** em api.slack.com/apps, crie um app (ou use um existente), ative **Incoming Webhooks**, clique em **Add New Webhook** e escolha onde o resumo deve chegar (de preferência um canal privado seu). Cole a URL gerada em `SLACK_WEBHOOK_URL`.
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
- [ ] "Enviar ao Slack" mostra a prévia, e o Slack só recebe a mensagem depois de "Confirmar envio"; "Cancelar" não envia nada.
- [ ] A mensagem que chega ao Slack é idêntica à prévia e segue o conteúdo do RF22, com links "Abrir no Gmail" que levam ao e-mail correto.
- [ ] Prévia com mais de 10 minutos, alterada ou de outro usuário é recusada sem enviar nada.
- [ ] Sem `SLACK_WEBHOOK_URL` (ou com URL fora de `https://hooks.slack.com/services/`), o botão fica desabilitado com a dica de configuração.
- [ ] Falha do Slack mostra o motivo, sem reenvio automático, e nem a URL do webhook nem o conteúdo aparecem no front-end ou nos logs.

---

## 11. Plano de entregas sugerido

| Sprint | Entregas |
|---|---|
| 1 | Setup Next.js + TypeScript, Google Cloud, vínculo Gmail (OAuth offline), middleware de acesso, listagem crua dos e-mails |
| 2 | Parser de e-mail, regras de pré-triagem, integração Gemini (classificação + resumo) |
| Slack | Envio do resumo ao Slack com prévia e confirmação (RF21–RF24, RNF08): `lib/slack.ts` com testes, rotas `slack/preview` e `slack/send`, botão e prévia no painel. Independe das sprints 3 e 4 |
| 3 | Sincronização incremental + node-cron local, painel com polling, resumo geral, ações/prazos, filtros |
| 4 | Notificações do navegador, VIP/Ignorar, feedback, configurações, exclusão de dados, testes, README de execução local |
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
| Resumo enviado ao lugar errado do Slack (canal público ou de outra equipe) | Prévia obrigatória com aviso do destino; orientação para usar um canal privado; envio só por confirmação |
| Vazamento da URL do webhook (quem tem a URL posta no canal) | URL só no servidor (`.env.local`, depois criptografada no banco), fora de logs e do front-end; se vazar, revogar o webhook no painel do Slack |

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
| RF-F09 | Em **Configurações → Slack**: cadastrar, trocar ou remover a URL do próprio Incoming Webhook, guardada em `UserApiKey` (`provider = SLACK_WEBHOOK`), criptografada e exibida mascarada. Substitui o `SLACK_WEBHOOK_URL` do `.env.local`. |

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
  - `getSlackWebhookUrl(userId)` → MVP: `SLACK_WEBHOOK_URL`; futuro: URL do usuário (RF-F09).
- `google-oauth.ts` expõe `createOAuthClient(creds)` e `gemini.ts` expõe `createGeminiClient(apiKey)` — recebem as credenciais por parâmetro.
- Fluxo OAuth próprio (não Auth.js) desde o início, já que o Client ID será dinâmico.
- O `state` do OAuth carrega o `userId`/e-mail pretendido (assinado), para o callback saber quais credenciais usar na troca do `code`.
- Criar as tabelas `UserGoogleCredential` e `UserApiKey` já na primeira migração (podem ficar vazias no MVP).
