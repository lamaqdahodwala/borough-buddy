import AsyncStorage from '@react-native-async-storage/async-storage';

import { createSeedDb, type MockDb } from '@/api/mockData';
import { logger } from '@/utils/logger';

const STORAGE_KEY = 'bb.mock.db.v1';

let cache: Promise<MockDb> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

async function loadFromStorage(): Promise<MockDb> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MockDb>;
      if (parsed.version === 1 && parsed.residents && parsed.meetups) return parsed as MockDb;
    }
  } catch {
    logger.warn('mock_db.load_failed');
  }
  const seeded = createSeedDb();
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

export function readDb(): Promise<MockDb> {
  cache ??= loadFromStorage();
  return cache;
}

/** Applies a mutation and persists it. Writes are serialized so concurrent taps can't interleave. */
export function mutateDb<T>(mutate: (db: MockDb) => T): Promise<T> {
  const run = writeQueue.then(async () => {
    const db = await readDb();
    const result = mutate(db);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    return result;
  });
  writeQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Re-seeds demo data. Demo residents stay signed in; accounts created during the demo are removed. */
export async function resetDb(): Promise<void> {
  await writeQueue;
  const previous = await readDb();
  const fresh = createSeedDb();
  for (const [token, userId] of Object.entries(previous.sessions)) {
    if (fresh.residents[userId]) fresh.sessions[token] = userId;
  }
  cache = Promise.resolve(fresh);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
}

/** Drops the in-memory copy so the next read comes from storage, like an app reload. */
export function clearMemoryCache(): void {
  cache = null;
}
