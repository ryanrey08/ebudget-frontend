import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as me } from "@/app/api/auth/me/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as proxyPost, GET as proxyGet } from "@/app/api/v1/[...path]/route";
import { SESSION_COOKIE, sanitizeRedirect } from "@/lib/auth/session";
import { clientAddress } from "@/lib/server/backend-auth";
import { escapeHtml, safeHref } from "@/lib/utils/html";
import { toCsv } from "@/lib/utils/csv";
import { requiredPermission } from "@/config/navigation";
import { ROUTES } from "@/lib/constants/routes";
import nextConfig from "../next.config";

/** Security hardening (docs/SECURITY_HARDENING.md). */
const ORIGIN = "http://localhost:3000";
const BACKEND = "http://10.15.0.14/api/v1";

function request(path: string, init: { method?: string; body?: BodyInit; cookie?: string | null; headers?: Record<string, string> } = {}) {
  const headers = new Headers({ origin: ORIGIN, host: "localhost:3000", "x-requested-with": "XMLHttpRequest", ...init.headers });
  const cookie = init.cookie === undefined ? "1|tok" : init.cookie;
  if (cookie) headers.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return new NextRequest(`${ORIGIN}${path}`, { method: init.method ?? "GET", headers, body: init.body });
}

describe("sanitizeRedirect (open redirect after sign-in)", () => {
  it.each(["/dashboard", "/appropriations/appropriations?fy=2026", "/a/b#c"])("keeps the same-origin path %s", (target) => {
    expect(sanitizeRedirect(target, "/fallback")).toBe(target);
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/\tevil",
    "javascript:alert(1)",
    "",
    null,
    undefined,
    `/${"a".repeat(3000)}`,
  ])("rejects %s", (target) => {
    expect(sanitizeRedirect(target as string | null | undefined, "/fallback")).toBe("/fallback");
  });

  it("leaves percent-encoded characters encoded (they stay part of the path)", () => {
    expect(sanitizeRedirect("/%0d%0aSet-Cookie:x", "/fallback")).toBe("/%0d%0aSet-Cookie:x");
  });
});

describe("clientAddress (X-Forwarded-For passed to the backend)", () => {
  it("keeps only the entry the nearest proxy added, so a client cannot pick its own address", () => {
    expect(clientAddress("1.1.1.1, 203.0.113.7", 0)).toBe("203.0.113.7");
    expect(clientAddress("203.0.113.7", 0)).toBe("203.0.113.7");
    expect(clientAddress("1.1.1.1, 203.0.113.7, 10.0.0.2", 1)).toBe("203.0.113.7");
    expect(clientAddress("::ffff:192.168.65.1", 0)).toBe("192.168.65.1");
    expect(clientAddress("2001:db8::1", 0)).toBe("2001:db8::1");
  });

  it.each(["", "not-an-ip", "999.1.1.1", "1.1.1.1, <script>", "a".repeat(80)])("drops the malformed value %s", (value) => {
    expect(clientAddress(value, 0)).toBeNull();
  });
});

describe("escapeHtml / safeHref (report HTML and links)", () => {
  it("escapes markup and both quote styles", () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe("&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;");
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(12.5)).toBe("12.5");
  });

  it.each(["/api/v1/files/1", "https://example.gov.ph/a.pdf", "blob:http://localhost:3000/uuid", "data:image/png;base64,AAAA"])("allows %s", (url) => {
    expect(safeHref(url)).toBe(url);
  });

  it.each(["javascript:alert(1)", " JavaScript:alert(1)", "java\tscript:alert(1)", "vbscript:x", "data:text/html,<script>", "//evil.example", "/\\evil", null, ""])(
    "blocks %s",
    (url) => {
      expect(safeHref(url)).toBeUndefined();
    },
  );
});

describe("CSV export (formula injection)", () => {
  it("prefixes text that a spreadsheet would run as a formula and keeps numbers", () => {
    const csv = toCsv(["a", "b", "c", "d"], [["=HYPERLINK(\"http://x\")", "@SUM(A1)", "-1500.00", -3], ["+cmd", "plain", null, "a,b"]]);
    const [, row1, row2] = csv.split("\n");
    expect(row1).toBe(`"'=HYPERLINK(""http://x"")",'@SUM(A1),-1500.00,-3`);
    expect(row2).toBe(`'+cmd,plain,,"a,b"`);
  });
});

describe("requiredPermission (route-level access in the UI)", () => {
  it("uses the most specific menu entry's permission", () => {
    expect(requiredPermission(ROUTES.users)).toBe("users.view");
    expect(requiredPermission(`${ROUTES.users}/42`)).toBe("users.view");
    expect(requiredPermission(ROUTES.gaaUpload)).toBe("appropriations.manage");
    expect(requiredPermission(ROUTES.appropriations)).toBe("appropriations.view");
    expect(requiredPermission(ROUTES.obligationManagement)).toBe("obligations.view");
  });

  it("needs nothing for pages outside the gated menu", () => {
    expect(requiredPermission(ROUTES.dashboard)).toBeUndefined();
    expect(requiredPermission(ROUTES.profile)).toBeUndefined();
  });
});

describe("auth token store", () => {
  const memoryStorage = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
      values: () => [...data.values()],
    };
  };

  afterEach(() => vi.unstubAllGlobals());

  it("keeps a token in memory only and removes the old sessionStorage copy", async () => {
    const sessionStorage = memoryStorage();
    const localStorage = memoryStorage();
    vi.stubGlobal("window", { sessionStorage, localStorage });
    sessionStorage.setItem("ebudget.auth.token", "stale");
    vi.resetModules();
    const store = await import("@/lib/api/auth-token");
    expect(store.getAuthToken()).toBeNull();
    expect(sessionStorage.getItem("ebudget.auth.token")).toBeNull();
    store.setAuthToken("abc");
    expect(store.getAuthToken()).toBe("abc");
    expect(sessionStorage.values()).not.toContain("abc");
    expect(localStorage.values()).not.toContain("abc");
    store.clearAuthToken();
    expect(store.getAuthToken()).toBeNull();
  });
});

describe("route handlers", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv("BACKEND_API_URL", BACKEND);
    vi.stubEnv("BACKEND_SYSTEM", "ebudget");
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("GET /api/auth/me refuses cross-site reads and requests without X-Requested-With", async () => {
    const cross = await me(request("/api/auth/me", { headers: { "sec-fetch-site": "cross-site", origin: "https://evil.example" } }));
    expect(cross.status).toBe(403);
    const bare = new NextRequest(`${ORIGIN}/api/auth/me`, { headers: { cookie: `${SESSION_COOKIE}=1|tok` } });
    expect((await me(bare)).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("the data proxy refuses bodies over the limit with 413 and never calls the backend", async () => {
    vi.stubEnv("PROXY_MAX_BODY_BYTES", "1024");
    const res = await proxyPost(request("/api/v1/appropriations", { method: "POST", body: "x".repeat(2048), headers: { "content-type": "text/plain" } }));
    expect(res.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("the data proxy passes only the trusted client address on", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
    await proxyGet(request("/api/v1/dashboard/overview", { headers: { "x-forwarded-for": "6.6.6.6, 203.0.113.7" } }));
    const headers: Headers = fetchMock.mock.calls[0][1].headers;
    expect(headers.get("X-Forwarded-For")).toBe("203.0.113.7");
  });

  it("login refuses oversized bodies before parsing them", async () => {
    const res = await login(request("/api/auth/login", { method: "POST", cookie: null, body: "{}", headers: { "content-type": "application/json", "content-length": String(64 * 1024) } }));
    expect(res.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("security headers (next.config.ts)", () => {
  it("sends CSP, framing, sniffing and referrer protections on every page", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*")!.headers;
    const get = (k: string) => all.find((h) => h.key === k)?.value;
    expect(get("X-Frame-Options")).toBe("DENY");
    expect(get("X-Content-Type-Options")).toBe("nosniff");
    expect(get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(get("Content-Security-Policy")).toContain("object-src 'none'");
    expect(get("Content-Security-Policy")).toContain("connect-src 'self'");
  });
});
