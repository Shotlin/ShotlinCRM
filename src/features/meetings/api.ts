export async function meetRequest<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? 'Shotlin Meet could not complete the request.');
  return result as T;
}

export const guestPath = (id: string) => `/meet/join/${id}`;
export const guestUrl = (id: string) => new URL(guestPath(id), window.location.origin).href;
