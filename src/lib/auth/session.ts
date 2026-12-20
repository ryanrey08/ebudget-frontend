/**
 * Name of the session cookie checked by middleware to guard protected routes.
 * In real auth mode it holds the backend's bearer token and is set by the
 * Next.js auth proxy as httpOnly (+ Secure in production), so scripts cannot
 * read it. The mock API sets a non-sensitive placeholder from the browser.
 */
export const SESSION_COOKIE = "ebudget_session";

/** Query parameter used to send the user back after signing in. */
export const REDIRECT_PARAM = "next";

/**
 * Only allow same-origin relative redirects. Rejects protocol-relative and
 * backslash forms ("//evil", "/\\evil", which browsers treat as "//evil"),
 * control characters and anything that resolves to another origin.
 */
export function sanitizeRedirect(target: string | null | undefined, fallback: string): string {
  if (!target || target.length > 2048 || !target.startsWith("/") || target.startsWith("//")) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(target)) return fallback;
  try {
    const base = "https://ebudget.invalid";
    const url = new URL(target, base);
    if (url.origin !== base) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
