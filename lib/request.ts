/** Die eine Stelle, an der die Oberfläche mit dem Server spricht. Jede Meldung sagt auf Deutsch, was los ist und was hilft. */
export const NO_CONNECTION = "Keine Verbindung zum Server. Bitte erneut versuchen.";
export const SIGNED_OUT = "Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.";
export const NO_ANSWER = "Der Server ist nicht erreichbar. Bitte erneut versuchen.";

/** Carries the HTTP status; without one there was no answer at all. */
export class RequestError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}
/** The change may have been stored although an error came back: broken connection, server trouble, or a repeat that meets its own first attempt (409). */
export const maybeStored = (error: unknown) =>
  error instanceof RequestError && (!error.status || error.status < 400 || error.status === 409 || error.status >= 500);

/** Like fetch, but a broken connection gets a readable message instead of the browser's „Failed to fetch“. */
export async function reach(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch (error) {
    if (init?.signal?.aborted) throw error; // left the page or timed out on purpose
    throw new RequestError(NO_CONNECTION);
  }
}
export async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await reach(path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  if (response.status === 401) throw new RequestError(SIGNED_OUT, 401);
  const value = await response.json().catch(() => null);
  if (value === null) throw new RequestError(NO_ANSWER, response.status);
  if (!response.ok) throw new RequestError(value.error || "Speichern oder Laden fehlgeschlagen.", response.status);
  return value as T;
}
