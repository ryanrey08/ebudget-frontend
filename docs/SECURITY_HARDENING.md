# Security hardening (ebudget-frontend)

Branch `feat/security-hardening`, cut from `feat/allotment-obligation-api`.
The frontend only. `backend-api` was not changed. The UI and features are
unchanged. The one new screen is a "no access" message on pages a user's role
does not allow.

## What was already in place (kept)

- The backend bearer token lives only in the httpOnly, SameSite=Lax session
  cookie `ebudget_session` (Secure in production). Scripts never see it.
- The browser only calls this app (`/api/auth/*`, `/api/v1/*`). The backend
  address is the server-only `BACKEND_API_URL`. No secret is in `NEXT_PUBLIC_*`.
- CSRF: the auth and data proxies require same-origin `Sec-Fetch-Site`/`Origin`
  and `X-Requested-With: XMLHttpRequest`.
- The proxy allow-lists request and response headers and refuses
  `/api/v1/auth/*`, dot segments and encoded slashes. It turns backend
  redirects into 502 and clears the cookie on a backend 401.
- Middleware sends visitors without a session cookie to `/login?next=…`.
  A 401 from any request ends the client session ("Session expired").
- Uploads check type and size in the UI before sending: GAA .xlsx ≤ 5 MB,
  documents ≤ 10 MB, logo ≤ 2 MB, signature ≤ 1 MB.
- The UI has no `dangerouslySetInnerHTML` and no `eval`. Report HTML escapes
  every value.
- `.env*` is git-ignored and docker-ignored. Only `.env.example` is tracked, and
  the git history has no other env file.

## Vulnerabilities found and fixed

| # | Issue | Risk | Fix |
|---|---|---|---|
| 1 | No security headers. Pages could be framed (clickjacking), no CSP, and `X-Powered-By: Next.js` was sent. | Medium | `next.config.ts`: CSP (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri`/`form-action 'self'`), X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, COOP, HSTS in production, `poweredByHeader: false`. |
| 2 | The client's `X-Forwarded-For` was passed to the backend as sent. A client could pick its own address and get around per-IP rate limits (for example login brute force). | Medium | `clientAddress()` in `backend-auth.ts` forwards one validated IP: the entry the nearest trusted proxy added (`TRUSTED_PROXY_HOPS`, default 0). |
| 3 | `GET /api/auth/me` had no cross-site or `X-Requested-With` check, unlike every other route. | Low | It now calls `rejectCrossSite`. |
| 4 | The data proxy buffered request bodies of any size (memory exhaustion). Login and password-change bodies were parsed at any size. | Medium | The proxy body is capped at 25 MB (`PROXY_MAX_BODY_BYTES`) and read as a stream, so oversized requests get 413 early. Auth bodies are capped at 16 KB. |
| 5 | `sanitizeRedirect` let `/\evil.example` through. Browsers read it as `//evil.example`, so it was an open redirect after sign-in. | Medium | Backslashes, control characters and over-long values are rejected. The target is resolved and must stay on the same origin. |
| 6 | Report previews (`srcDoc` iframes) and the print frame were not sandboxed. One escaping slip in report HTML would run script with the app's privileges. | Low (defence in depth) | `sandbox="allow-same-origin"` on the 11 BFARS previews (no scripts). The print frame also gets `allow-modals`. The 11 copies of the HTML escaper are replaced by one `escapeHtml()` that also escapes `'`. |
| 7 | Links built from data (`href={d.url}`, notification/report links) accepted `javascript:` URLs. | Low | `safeHref()` allows only same-origin paths, http(s), blob: and image/PDF data: URLs. `rel="noopener noreferrer"` is added on `target=_blank`. |
| 8 | CSV export allowed formula injection: a cell starting with `= + - @` runs as a formula in Excel. | Medium | Such text cells get a leading `'`. Numbers, negative ones included, are unchanged. |
| 9 | The legacy client token store wrote tokens to `sessionStorage`, where any script could read them. | Low (unused in real mode) | Tokens are kept in memory only. The old `sessionStorage` key is removed on first use. |
| 10 | On a 401 or expired session the RTK Query cache kept the previous user's data. | Low | Every `loggedOut` from an authenticated state now resets the API cache, not only manual logout. |
| 11 | Pages hidden from a role in the sidebar still rendered if the URL was typed. The backend refused the data with 403, but the page shell and actions showed. | Low | `AppShell` checks the page's permission (`requiredPermission()`, from the same navigation map the sidebar uses) and shows "You don't have access to this page". |
| 12 | Under the new CSP, zod v4's `new Function` probe would log CSP violations. | n/a | `z.config({ jitless: true })`. |

## Dependencies

`npm audit` before: 14 vulnerabilities (4 critical, 1 high, 9 moderate).
`npm audit` after: **0**.

| Package | Before | After | Why |
|---|---|---|---|
| next | 15.5.28 | 15.5.31 (patch) | Image-optimizer SVG bypass, HttpOnly cookie exposure on Edge routes, cross-client response injection |
| eslint-config-next | 15.5.28 | 15.5.31 | Kept in step with next |
| postcss (inside next) | 8.4.31 | 8.5.35 via `overrides` | High: XSS in stringify, sourceMappingURL file read. Next 15 pins 8.4.31. The override stays on 8.x. |
| vitest (dev) | 3.2.7 | 4.1.12 (major, dev only) | Critical: tinypool prototype pollution to RCE; @vitest/mocker path traversal. All 190 tests pass unchanged. |
| vite, cross-spawn, minimatch, semver (transitive) | vulnerable | patched | `npm audit fix` (no `--force`) |

No package was removed: every dependency is used.

## New server-only settings (optional)

- `TRUSTED_PROXY_HOPS` (default 0): extra trusted proxies between the one that
  appends the client address and this server. With nginx in front using
  `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`, leave it at 0.
- `PROXY_MAX_BODY_BYTES` (default 26214400 = 25 MB).

## Tests

- `tests/security.test.ts` covers redirects, XFF, escaping, `safeHref`, CSV,
  route permissions, the token store, the `/api/auth/me` CSRF check, the 413
  limits and the headers.
- `npx tsc --noEmit`, `npx eslint .` (0 problems), `npx vitest run` (190/190)
  and `next build` (with headers) all pass.
- I checked a production build on :3100 by hand:
  - the security headers are sent
  - `/api/auth/me` without `X-Requested-With`, or sent cross-site, gets 403
  - a request without a cookie gets 401
  - a 30 MB POST gets 413
  - a protected page redirects to the login page
  - `//evil.example` stays on the site
  - a sign-in with wrong credentials shows the backend's message
  - nothing is left in browser storage
- In a mock-mode build, the dashboard charts, BFARS 8 sandboxed preview, logout
  and the redirect after logout work with no CSP violation in the console.

## Remaining concerns

- CSP keeps `'unsafe-inline'` for scripts and styles. Next.js inlines its
  bootstrap scripts, and nonces would make every page dynamic. Moving to
  nonces is possible later.
- In production the app must sit behind a reverse proxy that appends the real
  client address to `X-Forwarded-For` (or Next must be reached directly).
- UI permission checks are convenience only. The backend must keep
  authorising every request (it does: 401/403).
- Mock demo passwords (`src/mocks/data/users.ts`, the login demo hint) ship in
  the bundle. They only work against the in-browser mock, not the backend.
- Upload type checks in the browser rely on the file name and MIME type. The
  backend must validate content (magic bytes) and size too.
