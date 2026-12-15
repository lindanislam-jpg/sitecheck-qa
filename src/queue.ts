export function createQueue() {
  const chains = new Map<string, Promise<unknown>>();

  function enqueue<T>(id: string, task: () => Promise<T>): Promise<T> {
    const previous = chains.get(id) ?? Promise.resolve();
    const next = previous.then(task, () => task()) as Promise<T>;
    chains.set(id, next);
    return next;
  }

  function settled(): Promise<void> {
    return Promise.all([...chains.values()].map((promise) => promise.then(() => undefined, () => undefined))).then(
      () => undefined,
    );
  }

  return { enqueue, settled };
}
