export async function submitCircle<T>(path: string, body: Record<string, unknown>) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.message ?? "The request couldn’t be completed. Try again.");
  return result as T;
}

export function readError(error: unknown) {
  return error instanceof Error ? error.message : "The request couldn’t be completed. Try again.";
}
