import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  RATE_LIMIT_POLICIES,
  createRateLimiter,
  createUserConcurrencyController,
} from "../rate-limit";

describe("rate-limit", () => {
  it("aplica cooldown de 1 reclassificação a cada 60s por usuário", () => {
    let nowMs = 1_700_000_000_000;
    const limiter = createRateLimiter({ now: () => nowMs });

    assert.equal(RATE_LIMIT_POLICIES.digestReclassify.limit, 1);
    assert.equal(RATE_LIMIT_POLICIES.digestReclassify.windowMs, 60_000);

    const first = limiter.check("digestReclassify", "user-1");
    assert.equal(first.allowed, true);
    assert.equal(first.remaining, 0);

    nowMs += 10_000;
    const second = limiter.check("digestReclassify", "user-1");
    assert.equal(second.allowed, false);
    assert.equal(second.remaining, 0);
    assert.equal(second.retryAfterSeconds, 50);

    // Outro usuário não é afetado pelo cooldown do user-1
    const otherUser = limiter.check("digestReclassify", "user-2");
    assert.equal(otherUser.allowed, true);

    // Após 60s da primeira chamada, user-1 pode reclassificar novamente
    nowMs += 50_000;
    const afterCooldown = limiter.check("digestReclassify", "user-1");
    assert.equal(afterCooldown.allowed, true);
  });

  it("limita envios por minuto no Slack por usuário e isola buckets distintos", () => {
    let nowMs = 1_700_000_000_000;
    const limiter = createRateLimiter({ now: () => nowMs });
    const limit = RATE_LIMIT_POLICIES.slackSend.limit;

    assert.ok(limit >= 1 && limit <= 20);
    assert.equal(RATE_LIMIT_POLICIES.slackSend.windowMs, 60_000);

    for (let i = 0; i < limit; i++) {
      const res = limiter.check("slackSend", "user-1");
      assert.equal(res.allowed, true);
      assert.equal(res.remaining, limit - 1 - i);
    }

    const blocked = limiter.check("slackSend", "user-1");
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1 && blocked.retryAfterSeconds <= 60);

    // Bucket de teste/vínculo do Slack tem contagem independente
    const linkTest = limiter.check("slackLinkTest", "user-1");
    assert.equal(linkTest.allowed, true);

    // Avança além da janela de 60s
    nowMs += 60_001;
    const allowedAgain = limiter.check("slackSend", "user-1");
    assert.equal(allowedAgain.allowed, true);
  });

  it("deduplica execuções concorrentes idênticas do mesmo usuário", async () => {
    const controller = createUserConcurrencyController();
    let executions = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const task = async () => {
      executions++;
      await gate;
      return { ok: true, count: executions };
    };

    const p1 = controller.run("user-1", "24h", task);
    const p2 = controller.run("user-1", "24h", task);

    assert.equal(controller.isRunning("user-1"), true);
    release();

    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(executions, 1);
    assert.deepEqual(r1, { ok: true, count: 1 });
    assert.deepEqual(r2, { ok: true, count: 1 });
    assert.equal(controller.isRunning("user-1"), false);
  });

  it("serializa execuções concorrentes diferentes do mesmo usuário sem bloquear outros usuários", async () => {
    const controller = createUserConcurrencyController();
    const events: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const pUser1First = controller.run("user-1", "24h", async () => {
      events.push("u1:24h:start");
      await firstGate;
      events.push("u1:24h:end");
      return "24h";
    });

    // Segunda operação para o mesmo user-1 com chave diferente (ou exclusive) deve aguardar a primeira
    const pUser1Second = controller.run(
      "user-1",
      "7d:reclassify",
      async () => {
        events.push("u1:7d:start");
        events.push("u1:7d:end");
        return "7d";
      },
      { exclusive: true },
    );

    // Outro usuário executa em paralelo sem esperar user-1
    const pUser2 = controller.run("user-2", "24h", async () => {
      events.push("u2:24h:start");
      events.push("u2:24h:end");
      return "u2";
    });

    assert.equal(await pUser2, "u2");
    assert.deepEqual(events, ["u1:24h:start", "u2:24h:start", "u2:24h:end"]);

    releaseFirst();
    const [r1, r2] = await Promise.all([pUser1First, pUser1Second]);
    assert.equal(r1, "24h");
    assert.equal(r2, "7d");
    assert.deepEqual(events, [
      "u1:24h:start",
      "u2:24h:start",
      "u2:24h:end",
      "u1:24h:end",
      "u1:7d:start",
      "u1:7d:end",
    ]);
  });

  it("libera o lock do usuário mesmo quando a execução falha", async () => {
    const controller = createUserConcurrencyController();

    await assert.rejects(
      () =>
        controller.run("user-1", "24h", async () => {
          throw new Error("falha simulada");
        }),
      /falha simulada/,
    );

    assert.equal(controller.isRunning("user-1"), false);

    const recovered = await controller.run("user-1", "24h", async () => "ok");
    assert.equal(recovered, "ok");
  });
});
