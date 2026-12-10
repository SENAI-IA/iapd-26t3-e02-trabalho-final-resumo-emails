import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { ScheduledTask } from "node-cron";
import {
  DEFAULT_SYNC_CRON,
  isSchedulerStarted,
  resolveSyncCronExpression,
  startScheduler,
  stopScheduler,
} from "../scheduler";

function makeFakeTask(): ScheduledTask {
  return {
    id: "fake-task",
    start: () => {},
    stop: () => {},
    destroy: () => {},
    getStatus: () => "scheduled",
    execute: async () => {},
    getNextRun: () => null,
    getNextRuns: () => [],
    match: () => false,
    msToNext: () => null,
    isBusy: () => false,
    runsLeft: () => undefined,
    getPattern: () => DEFAULT_SYNC_CRON,
    lastRun: () => null,
    unref: () => {},
    ref: () => {},
    on: () => {},
    off: () => {},
    once: () => {},
  };
}

describe("scheduler", () => {
  afterEach(async () => {
    await stopScheduler();
  });

  it("valida expressão cron customizada e faz fallback para o padrão quando inválida", () => {
    assert.equal(resolveSyncCronExpression("*/5 * * * *"), "*/5 * * * *");
    assert.equal(resolveSyncCronExpression(undefined), DEFAULT_SYNC_CRON);
    assert.equal(resolveSyncCronExpression("invalida-cron"), DEFAULT_SYNC_CRON);
  });

  it("garante execução única via globalThis (evita duplicação no HMR) e dispara sync inicial", async () => {
    let scheduleCalls = 0;
    let syncCalls = 0;

    const fakeSchedule = (() => {
      scheduleCalls++;
      return makeFakeTask();
    }) as unknown as Parameters<typeof startScheduler>[0] extends { scheduleFn?: infer F }
      ? NonNullable<F>
      : never;

    const fakeSync = async () => {
      syncCalls++;
      return { totalUsers: 1, synced: 1, revoked: 0, failed: 0, totalNewEmails: 2 };
    };

    const first = startScheduler({
      cronExpression: "*/15 * * * *",
      runImmediate: true,
      syncFn: fakeSync,
      scheduleFn: fakeSchedule,
    });
    const second = startScheduler({
      cronExpression: "*/15 * * * *",
      runImmediate: true,
      syncFn: fakeSync,
      scheduleFn: fakeSchedule,
    });

    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(first.started, true);
    assert.equal(first.alreadyRunning, false);
    assert.equal(second.started, false);
    assert.equal(second.alreadyRunning, true);
    assert.equal(isSchedulerStarted(), true);
    assert.equal(scheduleCalls, 1);
    assert.equal(syncCalls, 1);
  });
});
