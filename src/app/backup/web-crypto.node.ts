import { webcrypto } from 'node:crypto';

/** jsdom has no `crypto.subtle`; specs that encrypt import this to use Node's. */
Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
