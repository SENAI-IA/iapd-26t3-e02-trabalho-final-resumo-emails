---
name: emailhub-coverage-report
description: Use para medir e versionar a cobertura de testes do EmailHub (exigência mínima de 60% nas regras de negócio). Gera o relatório com o coverage nativo do node:test, confere o mínimo, aponta os módulos mais fracos e commita o resultado em docs/coverage/.
---

# Relatório de cobertura do EmailHub

A meta do projeto é **no mínimo 60% de cobertura de linhas nas regras de negócio** (`src/lib`), com o relatório commitado no repositório. A pasta `/coverage` está no `.gitignore`; o relatório versionado fica em `docs/coverage/`.

## 1. Garantir que a suíte passa

```bash
npm test
```

Não gere relatório com teste falhando.

## 2. Gerar o relatório

```bash
npm run test:coverage:report
```

O script roda os testes com `--experimental-test-coverage`, restrito a `src/**/*.ts` e excluindo `src/generated/**` e os próprios testes, e grava:

- `docs/coverage/resumo.txt`: tabela por arquivo (linhas, branches, funções e linhas não cobertas).
- `docs/coverage/lcov.info`: formato LCOV, aceito por ferramentas como Codecov e a extensão Coverage Gutters. Fica só local (está no `.gitignore`), porque é gerado e muda a cada execução.

## 3. Conferir o mínimo

```bash
grep "all files" docs/coverage/resumo.txt
```

A primeira coluna é a porcentagem de linhas. Se estiver abaixo de 60%:

1. Liste os arquivos com menor porcentagem no `resumo.txt`.
2. Priorize regras de negócio puras (`rules.ts`, `parser.ts`, `slug-utils.ts`, `sync.ts` via `SyncDeps` falsos) antes de código que só chama APIs externas (`gmail.ts`, `google-oauth.ts`).
3. Escreva testes que cubram casos de falha, não só o caminho feliz.

## 4. Versionar

```bash
git add docs/coverage/resumo.txt
git commit -m "test(coverage): atualiza relatório de cobertura"
```

Atualize o relatório sempre que um PR adicionar ou remover testes, e cite a porcentagem atual no README.
