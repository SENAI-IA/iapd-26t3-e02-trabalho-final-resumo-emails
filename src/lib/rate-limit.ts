import "server-only";

export type RateLimitPolicy = {
  /** Número máximo de requisições permitidas dentro da janela. */
  limit: number;
  /** Tamanho da janela deslizante em milissegundos. */
  windowMs: number;
};

export const RATE_LIMIT_POLICIES = {
  /** Reclassificação completa com Gmail + Gemini: no máximo 1 a cada 60s por usuário. */
  digestReclassify: { limit: 1, windowMs: 60_000 },
  /** Leitura normal de digest: protege contra flood mantendo folga para o painel. */
  digestRead: { limit: 30, windowMs: 60_000 },
  /** Envios para o Slack (/api/slack/send): no máximo 10 por minuto por usuário. */
  slackSend: { limit: 10, windowMs: 60_000 },
  /** Vinculação/teste de webhook do Slack (/api/slack): no máximo 5 por minuto por usuário. */
  slackLinkTest: { limit: 5, windowMs: 60_000 },
  /** Sincronização manual (/api/sync): no máximo 6 por minuto por usuário. */
  syncManual: { limit: 6, windowMs: 60_000 },
} as const satisfies Record<string, RateLimitPolicy>;

export type RateLimitBucket = keyof typeof RATE_LIMIT_POLICIES;

export type RateLimitResult =
  | {
      allowed: true;
      remaining: number;
      resetAt: number;
    }
  | {
      allowed: false;
      remaining: 0;
      retryAfterSeconds: number;
      resetAt: number;
    };

export type RateLimiter = {
  check: (bucket: RateLimitBucket, userId: string) => RateLimitResult;
  reset: () => void;
};

const MAX_TRACKED_KEYS = 2_000;

/**
 * Cria um rate limiter em memória baseado em janela deslizante por (bucket, userId).
 * Aceita `now` injetável para testes determinísticos.
 */
export function createRateLimiter(deps?: { now?: () => number }): RateLimiter {
  const nowFn = deps?.now ?? (() => Date.now());
  const hits = new Map<string, number[]>();

  function pruneIfNeeded(now: number) {
    if (hits.size <= MAX_TRACKED_KEYS) return;
    const maxWindow = Math.max(
      ...Object.values(RATE_LIMIT_POLICIES).map((policy) => policy.windowMs),
    );
    for (const [key, timestamps] of hits) {
      const fresh = timestamps.filter((ts) => now - ts < maxWindow);
      if (fresh.length === 0) {
        hits.delete(key);
      } else {
        hits.set(key, fresh);
      }
    }
  }

  return {
    check(bucket: RateLimitBucket, userId: string): RateLimitResult {
      const policy = RATE_LIMIT_POLICIES[bucket];
      const now = nowFn();
      const key = `${bucket}:${userId}`;
      const existing = hits.get(key) ?? [];
      const fresh = existing.filter((ts) => now - ts < policy.windowMs);

      if (fresh.length >= policy.limit) {
        const oldest = fresh[0] ?? now;
        const resetAt = oldest + policy.windowMs;
        const retryAfterMs = Math.max(1, resetAt - now);
        hits.set(key, fresh);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
          resetAt,
        };
      }

      fresh.push(now);
      hits.set(key, fresh);
      pruneIfNeeded(now);

      return {
        allowed: true,
        remaining: Math.max(0, policy.limit - fresh.length),
        resetAt: fresh[0] + policy.windowMs,
      };
    },
    reset() {
      hits.clear();
    },
  };
}

export type UserConcurrencyController = {
  /**
   * Garante no máximo uma execução ativa por `userId`.
   * Chamadas concorrentes não-exclusivas com a mesma `key` compartilham a mesma Promise;
   * chamadas com `key` distinta ou `exclusive: true` aguardam a conclusão da anterior.
   */
  run: <T>(
    userId: string,
    key: string,
    fn: () => Promise<T>,
    options?: { exclusive?: boolean },
  ) => Promise<T>;
  isRunning: (userId: string) => boolean;
};

export function createUserConcurrencyController(): UserConcurrencyController {
  const tails = new Map<string, Promise<unknown>>();
  const active = new Map<
    string,
    { key: string; exclusive: boolean; promise?: Promise<unknown> }
  >();

  return {
    run<T>(
      userId: string,
      key: string,
      fn: () => Promise<T>,
      options?: { exclusive?: boolean },
    ): Promise<T> {
      const exclusive = Boolean(options?.exclusive);
      const current = active.get(userId);
      if (!exclusive && current?.promise && !current.exclusive && current.key === key) {
        return current.promise as Promise<T>;
      }

      const previous = tails.get(userId);
      const entry: { key: string; exclusive: boolean; promise?: Promise<T> } = {
        key,
        exclusive,
      };

      const taskPromise = (async (): Promise<T> => {
        if (previous) {
          await previous.catch(() => {});
        }
        try {
          return await fn();
        } finally {
          if (tails.get(userId) === entry.promise) {
            tails.delete(userId);
          }
          if (active.get(userId) === entry) {
            active.delete(userId);
          }
        }
      })();

      entry.promise = taskPromise;
      tails.set(userId, taskPromise);
      active.set(userId, entry);
      return taskPromise;
    },
    isRunning(userId: string): boolean {
      return tails.has(userId);
    },
  };
}

const globalForRateLimit = globalThis as unknown as {
  __emailhubRateLimiter?: RateLimiter;
  __emailhubDigestConcurrency?: UserConcurrencyController;
};

export function getRateLimiter(): RateLimiter {
  if (!globalForRateLimit.__emailhubRateLimiter) {
    globalForRateLimit.__emailhubRateLimiter = createRateLimiter();
  }
  return globalForRateLimit.__emailhubRateLimiter;
}

export function checkRateLimit(bucket: RateLimitBucket, userId: string): RateLimitResult {
  return getRateLimiter().check(bucket, userId);
}

export function getDigestConcurrencyController(): UserConcurrencyController {
  if (!globalForRateLimit.__emailhubDigestConcurrency) {
    globalForRateLimit.__emailhubDigestConcurrency = createUserConcurrencyController();
  }
  return globalForRateLimit.__emailhubDigestConcurrency;
}
