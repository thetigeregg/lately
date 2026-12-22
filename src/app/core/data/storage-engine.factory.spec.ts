import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { DexieStorageEngine } from './dexie-storage-engine';
import type { SqliteConnection } from './sqlite-connection';
import { SqliteStorageEngine } from './sqlite-storage-engine';
import { StorageEngineFactory } from './storage-engine.factory';

const isNativePlatformMock = vi.fn<() => boolean>();
const openConnectionMock = vi.fn<() => Promise<SqliteConnection>>();

vi.mock('../utils/native-platform.util', () => ({
  isNativePlatform: () => isNativePlatformMock(),
}));

vi.mock('./sqlite-connection', () => ({
  openCapacitorSqliteConnection: () => openConnectionMock(),
}));

describe('StorageEngineFactory', () => {
  const dexieEngine = {};
  let factory: StorageEngineFactory;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: DexieStorageEngine, useValue: dexieEngine }],
    });
    factory = TestBed.inject(StorageEngineFactory);
  });

  it('throws if the engine is requested before initialize()', () => {
    expect(() => factory.getEngine()).toThrow(/initialize\(\) must complete/);
  });

  it('uses Dexie in the browser', async () => {
    isNativePlatformMock.mockReturnValue(false);
    await factory.initialize();
    expect(factory.getEngine()).toBe(dexieEngine);
    expect(openConnectionMock).not.toHaveBeenCalled();
  });

  it('uses SQLite on iOS, opening it only once', async () => {
    isNativePlatformMock.mockReturnValue(true);
    openConnectionMock.mockResolvedValue({} as SqliteConnection);
    await factory.initialize();
    await factory.initialize();
    expect(factory.getEngine()).toBeInstanceOf(SqliteStorageEngine);
    expect(openConnectionMock).toHaveBeenCalledTimes(1);
  });

  it('fails instead of falling back to Dexie when SQLite cannot be opened', async () => {
    isNativePlatformMock.mockReturnValue(true);
    openConnectionMock.mockRejectedValue(new Error('cannot open'));
    await expect(factory.initialize()).rejects.toThrow('cannot open');
    expect(() => factory.getEngine()).toThrow(/initialize\(\) must complete/);
  });
});
