import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatNewEmailsBanner, formatRelativeSyncTime } from "../relative-time";

describe("relative-time", () => {
  const baseNow = Date.parse("2026-12-10T12:00:00.000Z");

  it("formata intervalos relativos de sincronização em português", () => {
    assert.equal(formatRelativeSyncTime(null, baseNow), "Ainda não sincronizado");
    assert.equal(formatRelativeSyncTime("data-invalida", baseNow), "Ainda não sincronizado");
    assert.equal(formatRelativeSyncTime("2026-12-10T11:59:30.000Z", baseNow), "Atualizado agora");
    assert.equal(formatRelativeSyncTime("2026-12-10T11:57:00.000Z", baseNow), "Atualizado há 3 min");
    assert.equal(formatRelativeSyncTime("2026-12-10T10:00:00.000Z", baseNow), "Atualizado há 2 h");
    assert.equal(formatRelativeSyncTime("2026-12-09T11:00:00.000Z", baseNow), "Atualizado há 1 dia");
    assert.equal(formatRelativeSyncTime("2026-12-07T11:00:00.000Z", baseNow), "Atualizado há 3 dias");
  });

  it("formata singular e plural do aviso de novos e-mails", () => {
    assert.equal(formatNewEmailsBanner(0), "");
    assert.equal(formatNewEmailsBanner(1), "1 novo e-mail");
    assert.equal(formatNewEmailsBanner(3), "3 novos e-mails");
  });
});
