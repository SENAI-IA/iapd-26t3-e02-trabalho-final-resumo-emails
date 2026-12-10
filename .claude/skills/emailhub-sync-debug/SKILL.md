---
name: emailhub-sync-debug
description: Use quando um e-mail não aparece no painel do EmailHub, aparece sem resumo de IA, ou a sincronização fica em ERRO/SINCRONIZANDO. Diagnostica em ordem o estado do usuário no banco, o cursor do Gmail (historyId), a pré-triagem e o Gemini, até achar onde o e-mail se perdeu.
---

# Depuração da sincronização do EmailHub

O caminho de um e-mail é: Gmail → `src/lib/gmail.ts` → `src/lib/sync.ts` → `src/lib/rules.ts` → `src/lib/gemini.ts` → tabela `EmailSummary` → `/api/digest` → painel. Descubra em qual etapa ele parou, de trás para frente.

Nunca imprima o conteúdo do `.env.local` nem tokens durante o diagnóstico.

Para inspecionar o banco, abra o Prisma Studio (já vem com o projeto, sem instalar nada):

```bash
DATABASE_URL=file:./prisma/dev.db npx prisma studio
```

## 1. O e-mail está no banco?

Na tabela `EmailSummary`, ordene por `receivedAt` e procure o e-mail pelo assunto. Observe `importance`, `source`, `reason`, `receivedAt` e `expiresAt`.

- **Está, mas não aparece no painel:** confira o período selecionado (`receivedAt` dentro de 24h/3d/7d) e os filtros ativos na tela.
- **Está com `reason = 'Aguardando resumo por IA.'`:** o Gemini falhou ou não há `GEMINI_API_KEY`. Vá para o passo 4.
- **Não está:** siga para o passo 2.

## 2. Qual é o estado do usuário?

Na tabela `User`, confira `gmailLinked`, `syncStatus`, `lastSyncedAt` e `lastHistoryId`.

| Estado | Significado | Ação |
|---|---|---|
| `DESVINCULADO` ou `gmailLinked = 0` | Token revogado (`invalid_grant`) | Fazer login de novo |
| `ERRO` | Último sync lançou exceção | Ver o log do servidor: `[sync]`, `[scheduler]` |
| `SINCRONIZANDO` por muito tempo | Servidor caiu no meio de um sync | Disparar `POST /api/sync` (o lock é em memória) |
| `lastSyncedAt` antigo | Agendador parado | Ver `[scheduler]` no log; checar `DISABLE_SCHEDULER` e `SYNC_INTERVAL_CRON` |

## 3. O Gmail entregou o ID?

O sync incremental usa `users.history.list` desde `lastHistoryId` (`listInboxMessageIdsSinceHistory`).

- **E-mail enviado para a própria caixa** (ex.: automação n8n): ele entra como evento `labelsAdded` com `INBOX`, não como `messagesAdded`. Se `historyTypes` só tiver `"messageAdded"`, o incremental não o vê. Confirme os `historyTypes` em `src/lib/gmail.ts`.
- **Mais de 50 e-mails entre dois syncs:** o incremental corta em `MAX_SYNC_EMAILS`; os excedentes podem ficar de fora.
- **historyId expirado** (HTTP 404): o sync cai em `FALLBACK_INITIAL` e relista as últimas 24 h.

Para forçar uma carga completa sem mexer no banco:

```bash
curl -X POST http://localhost:3000/api/sync -H 'Content-Type: application/json' \
  -b 'emailhub_session=<cookie do navegador>' -d '{"forceFull":true}'
```

Ou, pelo painel, use "Atualizar agora".

## 4. A classificação falhou?

- Log `[gemini] Modelo "..." indisponível`: houve fallback entre modelos; se todos falharem, o e-mail fica como pendente e é reprocessado no próximo sync.
- Log `[sync] Falha na classificação Gemini`: veja a mensagem; 429/503 são transitórios.
- E-mail classificado como BAIXA sem passar pela IA: confira a ordem das regras em `src/lib/rules.ts` (ignorado, promoções, social, `List-Unsubscribe`, envio automático). Um slug ALTA/MEDIA do usuário força o envio ao Gemini.

## 5. Corrigir

Achou a causa no código? Siga a skill `emailhub-security-fix` (teste vermelho primeiro) para corrigir e entregar por PR.
