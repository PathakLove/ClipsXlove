import { getBackendUrl } from "./env";

// Thin wrapper around the processing backend. Server-only. Every call has a
// timeout so a stuck render cannot hold a request open forever.
export class BackendError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export async function backendJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${getBackendUrl()}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
      ...init,
    });
  } catch {
    throw new BackendError(503, "The processing server is unreachable right now.");
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 200);
    throw new BackendError(res.status, detail || `Processing server returned ${res.status}.`);
  }
  return (await res.json()) as T;
}

export function jobPath(jobId: string): string {
  return `/api/jobs/${encodeURIComponent(jobId)}`;
}
