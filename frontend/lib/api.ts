export function getApiUrl(path: string): string {
  return "/api/backend" + (path.startsWith("/") ? path : "/" + path);
}

export interface ApiError extends Error {
  status?: number;
  detail?: string;
}

export async function apiRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("X-PodcastOS-Local", "1");
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(getApiUrl(path), {
    ...init,
    headers,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      const message = errBody.detail || errBody.error;
      if (typeof message === "string") detail = message;
    } catch {
      // ignore non-json
    }
    const error = new Error(detail) as ApiError;
    error.status = res.status;
    error.detail = detail;
    throw error;
  }

  return res;
}

export async function apiFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiRequest(path, init);
  return (await response.json()) as T;
}

export interface BackendHealth {
  configured: boolean;
  reachable: boolean;
  execution_mode: "live" | "deterministic" | "demo-only" | "unavailable";
  gemini_configured?: boolean;
  tavily_configured?: boolean;
  runtime?: "private" | "public-demo";
  search_engine?: string;
  database?: string;
  indexed_passages?: number;
  message?: string;
}

export async function fetchBackendHealth(): Promise<BackendHealth> {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (!res.ok) {
      return { configured: false, reachable: false, execution_mode: "unavailable", message: `Health check failed (${res.status})` };
    }
    return (await res.json()) as BackendHealth;
  } catch {
    return { configured: false, reachable: false, execution_mode: "unavailable", message: "Could not check backend health." };
  }
}
