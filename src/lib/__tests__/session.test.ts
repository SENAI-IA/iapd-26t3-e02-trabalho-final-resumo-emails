import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSessionVersionCurrent, revokeUserSession } from "../session";

describe("session", () => {
  it("aceita somente sessão cuja versão coincide com a do banco", () => {
    assert.equal(isSessionVersionCurrent(0, 0), true);
    assert.equal(isSessionVersionCurrent(3, 3), true);
    assert.equal(isSessionVersionCurrent(undefined, 0), false);
    assert.equal(isSessionVersionCurrent(1, 2), false);
    assert.equal(isSessionVersionCurrent(2, 1), false);
  });

  it("incrementa sessionVersion filtrando por userId e versão atual para não revogar sessão mais nova", async () => {
    const calls: Array<{
      where: { id: string; sessionVersion: number };
      data: { sessionVersion: { increment: number } };
    }> = [];

    await revokeUserSession("user-1", 2, {
      updateMany: async (args) => {
        calls.push(args);
        return { count: 1 };
      },
    });

    assert.deepEqual(calls, [
      {
        where: { id: "user-1", sessionVersion: 2 },
        data: { sessionVersion: { increment: 1 } },
      },
    ]);
  });

  it("não altera o banco ao revogar cookie legado sem sessionVersion", async () => {
    let called = false;

    await revokeUserSession("user-1", undefined, {
      updateMany: async () => {
        called = true;
        return { count: 0 };
      },
    });

    assert.equal(called, false);
  });
});
