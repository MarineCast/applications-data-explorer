import { expect, it, vi } from "vitest";
import { AsyncCache } from "./asyncCache";
it("shares requests and evicts least recently used entries within count and byte budgets", async () => {
  const cache = new AsyncCache<string>(2, 5, value => value.length);
  const load = vi.fn(async () => "abc");
  const first = cache.get("a", load);
  expect(cache.get("a", load)).toBe(first);
  await first;
  await cache.get("b", async () => "de");
  expect(cache.get("a", load)).toBe(first);
  await cache.get("c", async () => "f");
  expect(cache.get("a", load)).toBe(first);
  await cache.get("large", async () => "oversized");
  await cache.get("a", load);
  expect(load).toHaveBeenCalledTimes(2);
});
it("does not let an evicted rejected request delete its replacement", async () => {
  const cache = new AsyncCache<string>(1);
  let reject!: (error: Error) => void;
  const old = cache.get("a", () => new Promise((_, fail) => { reject = fail; }));
  await cache.get("b", async () => "b");
  const replacement = cache.get("a", async () => "new");
  reject(new Error("old failure"));
  await expect(old).rejects.toThrow("old failure");
  expect(cache.get("a", async () => "unexpected")).toBe(replacement);
  await expect(replacement).resolves.toBe("new");
});
