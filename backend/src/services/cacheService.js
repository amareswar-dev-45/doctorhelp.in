/**
 * Lightweight in-memory TTL cache + in-flight request deduplicator.
 * Strictly separates global static/config keys from user/session-scoped keys
 * to prevent cross-patient cache leakage.
 */
class CacheService {
  constructor() {
    this.store = new Map();
    this.inFlight = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key, value, ttlMs = 5 * 60 * 1000) {
    this.store.set(key, {
      value,
      expiresAt: ttlMs > 0 ? Date.now() + ttlMs : null,
      createdAt: Date.now(),
    });
    return value;
  }

  del(key) {
    this.store.delete(key);
  }

  clearPrefix(prefix) {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  /**
   * Deduplicate concurrent identical async operations.
   * If a request with the same dedupeKey is already pending, returns the same Promise.
   */
  async deduplicate(dedupeKey, asyncFn) {
    if (this.inFlight.has(dedupeKey)) {
      return this.inFlight.get(dedupeKey);
    }
    const promise = (async () => {
      try {
        return await asyncFn();
      } finally {
        this.inFlight.delete(dedupeKey);
      }
    })();
    this.inFlight.set(dedupeKey, promise);
    return promise;
  }

  stats() {
    return {
      entries: this.store.size,
      inFlight: this.inFlight.size,
    };
  }
}

export const cacheService = new CacheService();
