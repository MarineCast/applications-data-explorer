/** Bounded LRU ownership of shared requests; evicted results can still finish for callers. */
export class AsyncCache<T> {
  private entries = new Map<string, { promise: Promise<T>; weight: number }>();

  constructor(private capacity: number, private maxWeight = Infinity, private weigh: (value: T) => number = () => 1) {}

  get(key: string, load: () => Promise<T>): Promise<T> {
    const found = this.entries.get(key);
    if (found) {
      this.entries.delete(key);
      this.entries.set(key, found);
      return found.promise;
    }
    const entry = { promise: Promise.resolve().then(load), weight: 0 };
    this.entries.set(key, entry);
    this.trim();
    void entry.promise.then(value => {
      if (this.entries.get(key) !== entry) return;
      entry.weight = this.weigh(value);
      this.trim();
    }, () => {
      // An old rejected request must not evict a newer request for the same key.
      if (this.entries.get(key) === entry) this.entries.delete(key);
    });
    return entry.promise;
  }

  private trim() {
    let weight = [...this.entries.values()].reduce((sum, entry) => sum + entry.weight, 0);
    for (const [key, entry] of this.entries) {
      if (this.entries.size <= this.capacity && weight <= this.maxWeight) break;
      this.entries.delete(key);
      weight -= entry.weight;
    }
  }
}
