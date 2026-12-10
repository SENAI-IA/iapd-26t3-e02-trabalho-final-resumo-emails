import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatSlugsForPrompt, normalizeSlug, slugMatchesText } from "../slug-utils";

describe("slug-utils", () => {
  it("normaliza espaços, acentos, maiúsculas e caracteres especiais", () => {
    assert.equal(normalizeSlug("  Projeto Alpha!! "), "projeto-alpha");
    assert.equal(normalizeSlug("Reunião_de_Aprovação"), "reuniao-de-aprovacao");
    assert.equal(normalizeSlug("fatura---aws"), "fatura-aws");
    assert.equal(normalizeSlug("!!!"), "");
  });

  it("faz correspondência de slug com texto ignorando acentos e hífens", () => {
    assert.equal(slugMatchesText("projeto-alpha", "Atualização do Projeto Alpha hoje"), true);
    assert.equal(slugMatchesText("reuniao", "Convite para reunião semanal"), true);
    assert.equal(slugMatchesText("aws", "Fatura AWS - vencimento amanhã"), true);
    assert.equal(slugMatchesText("aws", "Notícia sobre paws e claws"), false);
  });

  it("formata slugs agrupados por importância para o prompt do Gemini", () => {
    assert.equal(formatSlugsForPrompt([]), "(nenhum)");

    const formatted = formatSlugsForPrompt([
      { slug: "projeto-alpha", importance: "ALTA" },
      { slug: "fatura-aws", importance: "ALTA" },
      { slug: "relatorio-semanal", importance: "MEDIA" },
      { slug: "newsletter-tech", importance: "BAIXA" },
    ]);

    assert.equal(
      formatted,
      "- ALTA: projeto-alpha, fatura-aws\n- MEDIA: relatorio-semanal\n- BAIXA: newsletter-tech",
    );
  });
});
