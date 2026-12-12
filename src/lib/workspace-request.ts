const defaultError = "The request couldn’t be completed. Try again.";

export async function submitCircle<T>(path: string, body: Record<string, unknown>) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof result?.message === "string" ? result.message : defaultError);
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error(defaultError);
  return result as T;
}

export function readError(error: unknown) {
  if (error instanceof TypeError) return "Check your connection and try again.";
  return error instanceof Error ? error.message : defaultError;
}
