---
name: emailhub-security-fix
description: Use ao receber um achado de segurança ou bug reportado no EmailHub (revisão de código, scanner, colega). Verifica se o problema existe de verdade, reproduz com teste que falha, corrige com o mínimo de mudança, valida a suíte e entrega por Pull Request documentando causa, impacto e correção.
---

# Correção de segurança no EmailHub

Fluxo usado na revisão de segurança do PR #7 (entidade HTML inválida travando o sync; prompt injection chegando ao Slack). Siga as regras de `docs/STEERING.md`.

## 1. Verificar antes de corrigir

Um achado é uma hipótese, não um fato.

1. Abra o arquivo e a linha citados e confirme que o código ainda é aquele (o relatório pode estar desatualizado).
2. Reproduza: escreva um script temporário ou rode a função com a entrada maliciosa.
   ```bash
   NODE_OPTIONS=--conditions=react-server node_modules/.bin/tsx src/probe-tmp.ts
   rm src/probe-tmp.ts
   ```
3. Avalie a gravidade **no contexto deste app**: quem consegue disparar (qualquer remetente de e-mail? só o usuário logado? só quem tem acesso ao banco?) e o que quebra.
4. Se o achado não se confirmar ou a correção sugerida quebrar o app, diga isso com a evidência, em vez de implementar.

Exemplo de reavaliação: uma CSP restritiva sugerida para "cabeçalhos de segurança" quebra o Next.js, que injeta scripts inline. Aplique os demais cabeçalhos e registre a CSP como pendente.

## 2. Teste vermelho

- Adicione o teste em `src/lib/__tests__/<modulo>.test.ts`, usando a entrada maliciosa real.
- Rode só esse arquivo e confirme que **falha pelo motivo certo**:
  ```bash
  node_modules/.bin/tsx --conditions=react-server --test src/lib/__tests__/<modulo>.test.ts
  ```

## 3. Correção mínima

- Corrija a causa. Quando o erro de um item puder derrubar um lote inteiro, adicione também isolamento (ex.: `parseGmailMessagesSafely` faz o parse de cada e-mail num `try/catch` próprio).
- Para dados vindos da IA ou de e-mails, prefira **sanitizar a descartar**: rejeitar um item inteiro permite que o atacante tire um e-mail da triagem.
- Não aproveite para refatorar código não relacionado.

## 4. Validar

```bash
npm test
npx tsc --noEmit
npm run lint
```

Todos devem passar. Se precisar mudar um teste existente por mudança de formato, preserve a intenção e explique no PR.

## 5. Entregar

1. Branch `fix/<assunto>` a partir da `main` atualizada.
2. Commit em Conventional Commits, em português, explicando causa e correção.
3. Confira `git remote -v` (só o repositório do grupo na SENAI-IA) e faça push da branch.
4. Abra o PR com as seções: **Resumo**, **Causa**, **Impacto antes da correção**, **Correção**, **Testes**. Peça revisão de outro integrante.
