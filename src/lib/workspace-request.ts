const defaultError = "The request couldn’t be completed. Try again.";

class WorkspaceRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function submitCircle<T>(path: string, body: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const result = await response.json().catch(() => null);
  signal?.throwIfAborted();
  if (!response.ok) throw new WorkspaceRequestError(typeof result?.message === "string" ? result.message : defaultError, response.status);
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new WorkspaceRequestError(defaultError, 502);
  return result as T;
}

export async function circleProgress(circleId: string) {
  const signal = AbortSignal.timeout(6_000);
  const response = await fetch(`/api/circles/${circleId}?view=progress`, { signal, cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new WorkspaceRequestError(defaultError, response.status);
  const result: { id: string; started: boolean; slot: number } = await response.json();
  return result;
}

export class CircleCommandUnconfirmed extends Error {
  constructor() {
    super("CirclePot couldn’t confirm the result. Check status or retry the same request.");
  }
}

export async function submitTrackedCircle<T>(path: string, body: Record<string, unknown>, recover: () => Promise<T | null>) {
  const signal = AbortSignal.timeout(12_000);
  try {
    return await submitCircle<T>(path, body, signal);
  } catch (error) {
    const ambiguous = signal.aborted || error instanceof TypeError || (error instanceof WorkspaceRequestError &&
      (error.status >= 500 || error.status === 408));
    if (!ambiguous) throw error;
    const recovered = await recover().catch(() => null);
    if (recovered) return recovered;
    throw new CircleCommandUnconfirmed();
  }
}

export function readError(error: unknown) {
  if (error instanceof TypeError) return "Check your connection and try again.";
  return error instanceof Error ? error.message : defaultError;
}
