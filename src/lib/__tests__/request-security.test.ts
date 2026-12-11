import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { appOrigin, isCrossOriginMutation } from "../request-security";

const APP = "http://localhost:3000";

describe("request-security", () => {
  it("deriva a origem do APP_URL e usa localhost:3000 quando ausente ou inválida", () => {
    assert.equal(appOrigin("https://emailhub.exemplo.com/algum/caminho"), "https://emailhub.exemplo.com");
    assert.equal(appOrigin(undefined), APP);
    assert.equal(appOrigin(""), APP);
    assert.equal(appOrigin("localhost:3000"), APP);
    assert.equal(appOrigin("nao-e-uma-url"), APP);
  });

  it("libera métodos de leitura mesmo vindos de outra origem", () => {
    assert.equal(isCrossOriginMutation("GET", "https://evil.test", null, APP), false);
    assert.equal(isCrossOriginMutation("HEAD", null, null, APP), false);
  });

  it("aceita POST/PUT/PATCH/DELETE com Origin igual ao APP_URL", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "post"]) {
      assert.equal(isCrossOriginMutation(method, APP, null, APP), false, method);
    }
  });

  it("bloqueia mutação de outra origem, inclusive subdomínio do mesmo site", () => {
    assert.equal(isCrossOriginMutation("POST", "https://evil.test", null, APP), true);
    assert.equal(isCrossOriginMutation("DELETE", "http://sub.localhost:3000", null, APP), true);
    assert.equal(isCrossOriginMutation("POST", "http://localhost:4000", null, APP), true);
  });

  it("usa o Referer quando não há Origin e bloqueia quando não há nenhum dos dois", () => {
    assert.equal(isCrossOriginMutation("POST", null, `${APP}/dashboard?x=1`, APP), false);
    assert.equal(isCrossOriginMutation("POST", null, "https://evil.test/page", APP), true);
    assert.equal(isCrossOriginMutation("POST", null, "não-é-url", APP), true);
    assert.equal(isCrossOriginMutation("POST", null, null, APP), true);
    assert.equal(isCrossOriginMutation("POST", "null", null, APP), true);
  });
});
