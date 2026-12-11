export type Api = <T>(path: string, init?: RequestInit) => Promise<T>;
export const post = (value?: unknown): RequestInit =>
  value === undefined
    ? { method: 'POST' }
    : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      };
