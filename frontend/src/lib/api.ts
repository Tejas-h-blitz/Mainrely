const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "";

type ApiErrorBody = {
  error?: {
    code?: string;
    message?: string;
  };
};

export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      credentials: "include",
    });
  } catch {
    throw new ApiRequestError(
      "Could not connect to Mainrely. Check that the API is running.",
      0,
      "NETWORK_ERROR",
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const result = (await response.json().catch(() => null)) as
    (T & ApiErrorBody) | null;
  if (!response.ok) {
    throw new ApiRequestError(
      result?.error?.message ?? "The request could not be completed.",
      response.status,
      result?.error?.code,
    );
  }
  if (result === null) {
    throw new ApiRequestError(
      "The server returned an invalid response.",
      response.status,
      "INVALID_RESPONSE",
    );
  }
  return result;
}
