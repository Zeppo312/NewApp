// Share only pending requests; completed progress is always read afresh.
const pending = new Map<string, Promise<unknown>>();

export function coalesceLottiProgressRead<T>(key: string, read: (signal: AbortSignal) => Promise<T>, force = false): Promise<T> {
  const existing = pending.get(key);
  if (existing && !force) return existing as Promise<T>;

  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout>;
  const task = new Promise<T>((resolve, reject) => {
    timeout = setTimeout(() => {
      controller.abort();
      reject(new Error('Progress request timed out'));
    }, 10_000);
    Promise.resolve().then(() => read(controller.signal)).then(resolve, reject);
  });
  pending.set(key, task);
  const clear = () => {
    clearTimeout(timeout);
    if (pending.get(key) === task) pending.delete(key);
  };
  void task.then(clear, clear);
  return task;
}
