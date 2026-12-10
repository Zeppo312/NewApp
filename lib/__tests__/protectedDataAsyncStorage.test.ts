import type { AsyncStorageStatic } from '@react-native-async-storage/async-storage';
import {
  createProtectedDataAsyncStorage,
  isProtectedDataUnavailableError,
  type ProtectedDataAppState,
} from '../protectedDataAsyncStorage';

// Exact error text from Sentry LOTTI-BABY-11 (iOS 26.5, de_DE).
const LOCKED_MESSAGE =
  'Failed to read storage file.Error Domain=NSCocoaErrorDomain Code=257 "Die Datei „manifest.json“ konnte nicht geöffnet werden, da du nicht die Zugriffsrechte hast, um sie anzuzeigen." UserInfo={NSFilePath=/var/mobile/Containers/Data/Application/X/Library/Application Support/com.LottiBaby.app/RCTAsyncLocalStorage_V1/manifest.json, NSUnderlyingError=0x1 {Error Domain=NSPOSIXErrorDomain Code=1 "Operation not permitted"}}';
const lockedError = () => Object.assign(new Error(LOCKED_MESSAGE), { key: 'manifest.json' });

type FakeBase = AsyncStorageStatic & { locked: boolean; data: Map<string, string> };

const createFakeBase = (): FakeBase => {
  const data = new Map<string, string>();
  const base = {
    locked: true,
    data,
    async getItem(key: string) {
      if (base.locked) throw lockedError();
      return data.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      if (base.locked) throw lockedError();
      data.set(key, value);
    },
    async removeItem(key: string) {
      if (base.locked) throw lockedError();
      data.delete(key);
    },
    async mergeItem() {
      if (base.locked) throw lockedError();
    },
    async clear() {
      if (base.locked) throw lockedError();
      data.clear();
    },
    async getAllKeys() {
      if (base.locked) throw lockedError();
      return [...data.keys()];
    },
    async multiGet(keys: readonly string[]) {
      if (base.locked) throw lockedError();
      return keys.map((key) => [key, data.get(key) ?? null] as [string, string | null]);
    },
    async multiSet(pairs: readonly (readonly [string, string])[]) {
      // multi* reject with an array of errors in the real module.
      if (base.locked) throw [lockedError()];
      pairs.forEach(([key, value]) => data.set(key, value));
    },
    async multiRemove(keys: readonly string[]) {
      if (base.locked) throw [lockedError()];
      keys.forEach((key) => data.delete(key));
    },
    async multiMerge() {
      if (base.locked) throw [lockedError()];
    },
    flushGetRequests: jest.fn(),
  };
  return base as unknown as FakeBase;
};

const createAppState = (initial: string) => {
  const listeners: ((state: string) => void)[] = [];
  const appState: ProtectedDataAppState & { set: (state: string) => void } = {
    currentState: initial,
    addEventListener: (_type, listener) => {
      listeners.push(listener as (state: string) => void);
      return { remove: () => undefined };
    },
    set(state: string) {
      (appState as { currentState: string }).currentState = state;
      listeners.forEach((listener) => listener(state));
    },
  };
  return appState;
};

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

describe('isProtectedDataUnavailableError', () => {
  it('recognizes the Data Protection errors from RNCAsyncStorage', () => {
    expect(isProtectedDataUnavailableError(lockedError())).toBe(true);
    expect(isProtectedDataUnavailableError([null, lockedError()])).toBe(true);
    expect(isProtectedDataUnavailableError(new Error(
      'Failed to write manifest file.Error Domain=NSCocoaErrorDomain Code=513 "x"',
    ))).toBe(true);
  });

  it('ignores unrelated storage errors', () => {
    expect(isProtectedDataUnavailableError(new Error('Failed to parse manifest'))).toBe(false);
    expect(isProtectedDataUnavailableError(new Error('NSPOSIXErrorDomain Code=13 "Permission denied"'))).toBe(false);
    expect(isProtectedDataUnavailableError(null)).toBe(false);
  });
});

describe('createProtectedDataAsyncStorage', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('waits while the device is locked instead of rejecting, then returns the real value', async () => {
    const base = createFakeBase();
    base.data.set('session', 'token');
    const appState = createAppState('background');
    const storage = createProtectedDataAsyncStorage(base, { appState });

    const onResolve = jest.fn();
    const onReject = jest.fn();
    storage.getItem('session').then(onResolve, onReject);
    await flush();
    expect(storage.isProtectedDataLocked()).toBe(true);

    // Retries in the background keep failing while the files are locked.
    jest.advanceTimersByTime(5_000);
    await flush();
    expect(onResolve).not.toHaveBeenCalled();
    expect(onReject).not.toHaveBeenCalled();

    // First unlock: the app becomes active and the queued read succeeds.
    base.locked = false;
    appState.set('active');
    await flush();
    expect(onReject).not.toHaveBeenCalled();
    expect(onResolve).toHaveBeenCalledWith('token');
    expect(storage.isProtectedDataLocked()).toBe(false);
  });

  it('queues writes made while locked and applies them in order after unlocking', async () => {
    const base = createFakeBase();
    const storage = createProtectedDataAsyncStorage(base, { appState: createAppState('background') });

    const first = storage.setItem('k', '1');
    await flush();
    const second = storage.multiSet([['k', '2']]);
    const read = storage.getItem('k');

    base.locked = false;
    jest.advanceTimersByTime(500); // background probe picks up the unlock
    await flush();
    await expect(first).resolves.toBeUndefined();
    await expect(second).resolves.toBeUndefined();
    await expect(read).resolves.toBe('2');
  });

  it('passes unrelated errors straight through', async () => {
    const base = createFakeBase();
    base.locked = false;
    const failure = new Error('disk full');
    base.getItem = jest.fn().mockRejectedValue(failure);
    const storage = createProtectedDataAsyncStorage(base, { appState: createAppState('background') });

    await expect(storage.getItem('x')).rejects.toBe(failure);
    expect(storage.isProtectedDataLocked()).toBe(false);
  });

  it('does not block forever in the foreground if the error persists', async () => {
    const base = createFakeBase();
    const storage = createProtectedDataAsyncStorage(base, { appState: createAppState('active') });

    const result = storage.getItem('x');
    const rejected = expect(result).rejects.toThrow('Failed to read storage file');
    // Probes keep failing although the app is active: not a Data Protection
    // case, so the real error surfaces after a short grace period.
    for (let i = 0; i < 6; i += 1) {
      jest.advanceTimersByTime(1_000);
      await flush();
    }
    await rejected;
  });

  it('invokes legacy callbacks once with the final result', async () => {
    const base = createFakeBase();
    base.data.set('a', 'b');
    const storage = createProtectedDataAsyncStorage(base, { appState: createAppState('background') });

    const callback = jest.fn();
    const promise = storage.getItem('a', callback);
    await flush();
    base.locked = false;
    jest.advanceTimersByTime(500);
    await flush();
    await expect(promise).resolves.toBe('b');
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(null, 'b');
  });
  it('re-probes right away when the app becomes active while a background probe is still running', async () => {
    const base = createFakeBase();
    base.data.set('session', 'token');
    const appState = createAppState('background');
    const storage = createProtectedDataAsyncStorage(base, { appState });
    const realGetItem = base.getItem.bind(base);
    let holdProbe = false;
    let failHeldProbe: (() => void) | null = null;
    base.getItem = (async (key: string) => {
      if (holdProbe && key === '@lotti/protected-data-probe') {
        holdProbe = false;
        // Issued while still locked; the answer arrives only after the unlock.
        return new Promise<string | null>((_resolve, reject) => { failHeldProbe = () => reject(lockedError()); });
      }
      return realGetItem(key);
    }) as typeof base.getItem;

    const onResolve = jest.fn();
    storage.getItem('session').then(onResolve);
    await flush();
    // Background back-off climbs to the long 30 s step (500+1000+2000+5000).
    await jest.advanceTimersByTimeAsync(8_500);
    holdProbe = true;
    await jest.advanceTimersByTimeAsync(10_000); // the next probe starts and hangs
    expect(failHeldProbe).not.toBeNull();

    base.locked = false;
    appState.set('active');
    await flush();
    failHeldProbe!();
    await flush();
    jest.advanceTimersByTime(1_000);
    await flush();
    expect(onResolve).toHaveBeenCalledWith('token');
    expect(storage.isProtectedDataLocked()).toBe(false);
  });
});
