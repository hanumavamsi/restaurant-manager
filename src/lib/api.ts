// Thin fetch wrapper. Throws ApiError with the parsed body on non-2xx so
// callers can branch on status (esp. 409 concurrency conflicts).

function extractMessage(body: unknown, status: number): string {
  if (!body || typeof body !== "object" || !("error" in body)) {
    return `Request failed (${status})`;
  }
  const err = (body as { error: unknown }).error;
  if (typeof err === "string") return err;
  // Defensive: a route should always send a string `error` (see
  // zodErrorMessage in lib/validation.ts), but if one ever sends a raw
  // object (e.g. zod's .flatten()) again, don't let it render as the
  // literal string "[object Object]" — dig out the first real message.
  if (err && typeof err === "object") {
    const flat = err as { formErrors?: string[]; fieldErrors?: Record<string, string[]> };
    const firstField = flat.fieldErrors && Object.values(flat.fieldErrors).flat()[0];
    return flat.formErrors?.[0] ?? firstField ?? `Request failed (${status})`;
  }
  return `Request failed (${status})`;
}

export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, body: unknown) {
    super(extractMessage(body, status));
    this.status = status;
    this.body = body;
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 204) return undefined as T;

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, body);
  }
  return body as T;
}

export function apiPost<T>(url: string, data?: unknown): Promise<T> {
  return apiFetch<T>(url, { method: "POST", body: data ? JSON.stringify(data) : undefined });
}

export function apiPatch<T>(url: string, data: unknown): Promise<T> {
  return apiFetch<T>(url, { method: "PATCH", body: JSON.stringify(data) });
}

export function apiDelete<T>(url: string): Promise<T> {
  return apiFetch<T>(url, { method: "DELETE" });
}
