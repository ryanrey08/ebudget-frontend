/**
 * Escapes text for HTML element content and quoted attribute values (both
 * quote styles), for documents built as strings (report previews, print
 * views, spreadsheet XML).
 */
export function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * A link target that is safe to put in href: a same-origin path, an http(s)
 * address, or a blob:/data: URL the app created for a picked file. Anything
 * else (javascript:, vbscript:, protocol-relative "//host") gives undefined.
 */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const value = url.trim();
  if (value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")) return value;
  // Strip characters browsers ignore inside a scheme (e.g. "java\tscript:").
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value.replace(/[\u0000-\u0020]/g, ""))?.[1]?.toLowerCase();
  if (scheme === "http" || scheme === "https" || scheme === "blob") return value;
  if (scheme === "data" && /^data:(image\/(png|jpeg|gif|webp)|application\/pdf)[;,]/i.test(value)) return value;
  return undefined;
}
