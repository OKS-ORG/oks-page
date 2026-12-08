// How the admin's screens, and the few forms on public pages, ask the site's server for something (audit Q6). One place for what every screen needs: send
// JSON, read the answer, take the server's own words when something is refused, and say plainly when the site could not
// be reached instead of leaving a button busy. It never throws, except when the asker cancels the request on purpose.
// A screen keeps its own words for when it fails ("It could not be added."); the server's words win when it gives some.

/** What is said when the request did not reach the site at all. */
export const OFFLINE = "The site could not be reached. Check your connection and try again.";

/** The server's words in a refused answer (`{ error: { message } }`, or `{ message }` from sign-in), else the fallback. */
export function failure(body: unknown, fallback: string): string {
  const answer = body as { error?: { message?: unknown }; message?: unknown } | null;
  const words = answer?.error?.message ?? answer?.message;
  return typeof words === "string" && words.trim() ? words : fallback;
}

export interface Answer<T> {
  /** The server said yes (a status from 200 to 299). */
  ok: boolean;
  /** The status, or 0 when the site could not be reached. */
  status: number;
  /** The answer read as JSON, or null when there was none. */
  body: T | null;
  /** When it failed: the words to show. Empty when it worked. */
  message: string;
  /** When the server said "too many tries": the seconds to wait, if it said how long. */
  retryAfter?: number;
}

export interface RequestOptions {
  /** GET when nothing is sent, POST when something is. */
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Sent as JSON. */
  json?: unknown;
  /** Sent as it is, for a file or a form. */
  body?: BodyInit;
  signal?: AbortSignal;
  /** Lets the request finish while the page is closing (small bodies only). */
  keepalive?: boolean;
  /** The screen's words for when it fails and the server gives none. */
  fallback?: string;
}

/** Asks the server. Resolves with what it said; rejects only when `signal` cancelled it. */
export async function request<T = unknown>(
  url: string,
  options: RequestOptions = {},
): Promise<Answer<T>> {
  const { json, body, signal, fallback = "That did not work. Try again." } = options;
  const sending = json !== undefined || body !== undefined;
  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? (sending ? "POST" : "GET"),
      ...(json !== undefined
        ? { headers: { "content-type": "application/json" }, body: JSON.stringify(json) }
        : body !== undefined
          ? { body }
          : {}),
      ...(signal ? { signal } : {}),
      ...(options.keepalive ? { keepalive: true } : {}),
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    return { ok: false, status: 0, body: null, message: OFFLINE };
  }
  const answer = (await response.json().catch(() => null)) as T | null;
  // Sign-in's limit says how long to wait in its own header; other answers use the standard one.
  const wait = Number(
    response.headers?.get("x-retry-after") ?? response.headers?.get("retry-after") ?? NaN,
  );
  return {
    ok: response.ok,
    status: response.status,
    body: answer,
    message: response.ok ? "" : failure(answer, fallback),
    ...(response.status === 429 && wait > 0 ? { retryAfter: Math.ceil(wait) } : {}),
  };
}

/** The same, for code that already catches: resolves with the answer, or throws the words to show. */
export async function requestOrThrow<T = unknown>(
  url: string,
  options: RequestOptions = {},
): Promise<T> {
  const answer = await request<T>(url, options);
  if (!answer.ok) throw new Error(answer.message);
  return answer.body as T;
}
