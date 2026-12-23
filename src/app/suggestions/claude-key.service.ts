import { Injectable, computed, signal } from '@angular/core';
import { registerPlugin } from '@capacitor/core';
import { isNativePlatform } from '../core/utils/native-platform.util';

interface KeychainPlugin {
  /** The native side answers null when there's no value. */
  get(options: { key: string }): Promise<{ value?: string } | null>;
  set(options: { key: string; value: string }): Promise<void>;
  remove(options: { key: string }): Promise<void>;
}

const KEY = 'claude-api-key';
/** Goes when the app is deleted, unlike what's in the Keychain. */
const INSTALL_MARK = 'claude-key-saved';
/** KeychainPlugin.swift. */
const Keychain = registerPlugin<KeychainPlugin>('Keychain');
/** For development in a browser: gone when the tab closes. */
const tabStorage: KeychainPlugin = {
  get: ({ key }) => Promise.resolve({ value: sessionStorage.getItem(key) ?? undefined }),
  set: ({ key, value }) => {
    sessionStorage.setItem(key, value);
    return Promise.resolve();
  },
  remove: ({ key }) => {
    sessionStorage.removeItem(key);
    return Promise.resolve();
  },
};

/** My Claude API key. It stays in the Keychain, out of the app's data and backups. */
@Injectable({ providedIn: 'root' })
export class ClaudeKeyService {
  private readonly store = isNativePlatform() ? Keychain : tabStorage;
  private readonly current = signal<string | null>(null);

  readonly key = this.current.asReadonly();
  /** Suggestions are on once there's a key. */
  readonly hasKey = computed(() => this.current() !== null);

  /** The app works without it, so a failure only leaves suggestions off. */
  async load(): Promise<void> {
    try {
      const key = (await this.store.get({ key: KEY }))?.value;
      if (key && !localStorage.getItem(INSTALL_MARK)) {
        // Left from before Lately was deleted and installed again.
        await this.store.remove({ key: KEY });
        return;
      }
      this.current.set(key ?? null);
    } catch (error: unknown) {
      console.error('Claude key not read', error);
    }
  }

  async save(key: string): Promise<void> {
    await this.store.set({ key: KEY, value: key });
    localStorage.setItem(INSTALL_MARK, 'yes');
    this.current.set(key);
  }

  async remove(): Promise<void> {
    await this.store.remove({ key: KEY });
    this.current.set(null);
  }
}
