/** Just enough IndexedDB for the tests: one database, one store, kept in memory in key order. */
export function fakeIdb(data = new Map<string, unknown>()) {
  type Range = { lo: string; hi: string }; const within = (k: string, r: string | Range) => (typeof r === 'string' ? k === r : k >= r.lo && k <= r.hi);
  const open = () => {
    const tx = () => {
      let open = 0, ended = false; const t = { oncomplete: null as null | (() => void), objectStore: () => os }, step = () => setTimeout(() => { if (!open && !ended) { ended = true; t.oncomplete?.(); } });
      const ask = (f: () => unknown) => { open++; const r = { result: undefined as unknown, onsuccess: null as null | (() => void), onerror: null }; setTimeout(() => { r.result = structuredClone(f()); r.onsuccess?.(); open--; step(); }); return r; };
      const keys = (r: string | Range) => [...data.keys()].filter(k => within(k, r)).sort();
      const os = { get: (k: string) => ask(() => data.get(k)), put: (v: unknown, k: string) => { const c = structuredClone(v); return ask(() => void data.set(k, c)); }, delete: (r: string | Range) => ask(() => keys(r).forEach(k => data.delete(k))), getAll: (r: Range) => ask(() => keys(r).map(k => data.get(k))), getAllKeys: (r: Range) => ask(() => keys(r)) };
      step(); return t;
    };
    const r = { result: { transaction: tx }, onsuccess: null as null | (() => void) }; setTimeout(() => r.onsuccess?.()); return r;
  };
  Object.assign(globalThis, { indexedDB: { open }, IDBKeyRange: { bound: (lo: string, hi: string): Range => ({ lo, hi }) } }); return data;
}
