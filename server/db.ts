import { MongoClient, type Db } from "mongodb";
import {
  DB_SERVER_SELECTION_TIMEOUT_MS,
  DB_SOCKET_TIMEOUT_MS,
} from "@/lib/constants";

interface MongoClientCache {
  client: MongoClient | null;
  promise: Promise<MongoClient> | null;
}

declare global {
  var __ibgfDashboardMongoCache: MongoClientCache | undefined;
}

const cache: MongoClientCache = globalThis.__ibgfDashboardMongoCache ?? {
  client: null,
  promise: null,
};

if (!globalThis.__ibgfDashboardMongoCache) {
  globalThis.__ibgfDashboardMongoCache = cache;
}

export class DatabaseUnavailableError extends Error {
  readonly code = "DATABASE_UNAVAILABLE";

  constructor(message = "Database service is temporarily unavailable.") {
    super(message);
    this.name = "DatabaseUnavailableError";
  }
}

export function resetCachedMongoClient(): void {
  const existing = cache.client;
  cache.client = null;
  cache.promise = null;
  if (existing) {
    void existing.close().catch(() => undefined);
  }
}

export function isMongoConnectionOrTimeoutError(error: unknown): boolean {
  if (error instanceof DatabaseUnavailableError) {
    return true;
  }
  if (!(error instanceof Error)) {
    return false;
  }
  const name = error.name;
  const code = (error as { code?: unknown }).code;
  return (
    name === "MongoServerSelectionError" ||
    name === "MongoNetworkError" ||
    name === "MongoNetworkTimeoutError" ||
    name === "MongoTopologyClosedError" ||
    name === "MongoParseError" ||
    name === "MongoNotConnectedError" ||
    name === "MongoExecutionTimeoutError" ||
    code === 50 // MaxTimeMSExpired
  );
}

/**
 * Server-only read-only MongoDB connection helper.
 * - Caches one actively connected MongoClient and one shared in-flight promise.
 * - Resets cached state if connection establishment fails or topology closes.
 * - Enforces finite server-selection and socket timeouts.
 * - Never creates collections, never creates or syncs indexes, and never writes.
 * - Never connects during static build or in synthetic preview mode.
 */
export async function getReadOnlyDatabase(): Promise<Db> {
  const mongoUri = process.env.MONGODB_URI?.trim();
  if (!mongoUri) {
    throw new DatabaseUnavailableError(
      "Database connection is not configured.",
    );
  }

  if (cache.client) {
    try {
      await cache.client.db().command({ ping: 1 });
      return cache.client.db();
    } catch {
      resetCachedMongoClient();
    }
  }

  if (!cache.promise) {
    const client = new MongoClient(mongoUri, {
      serverSelectionTimeoutMS: DB_SERVER_SELECTION_TIMEOUT_MS,
      socketTimeoutMS: DB_SOCKET_TIMEOUT_MS,
      maxPoolSize: 10,
      minPoolSize: 0,
      readPreference: "primaryPreferred",
    });

    client.on("topologyClosed", () => {
      if (cache.client === client) {
        cache.client = null;
        cache.promise = null;
      }
    });

    cache.promise = client
      .connect()
      .then((connectedClient) => {
        cache.client = connectedClient;
        return connectedClient;
      })
      .catch((error: unknown) => {
        cache.client = null;
        cache.promise = null;
        void client.close().catch(() => undefined);
        throw error;
      });
  }

  try {
    const connected = await cache.promise;
    return connected.db();
  } catch (error: unknown) {
    cache.client = null;
    cache.promise = null;
    if (isMongoConnectionOrTimeoutError(error)) {
      throw new DatabaseUnavailableError(
        "Database service is temporarily unavailable.",
      );
    }
    throw new DatabaseUnavailableError(
      "Unable to reach the lead database right now.",
    );
  }
}
