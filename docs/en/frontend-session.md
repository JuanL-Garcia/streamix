**Language / Idioma:** [English](frontend-session.md) · [Español](../frontend-session.md)

# React sessions, role-based routes, and logout

Original update: October 15, 2026. Test totals below belong to that implementation record, not the complete current beta.

## Navigation

Authentication is confirmed exclusively by `/api/me`; a stored token is only a restoration candidate. During `checking`, a waiting screen offers retry for connectivity failures without exposing private content.

- `ROLE_USER`: home at `/`.
- `ROLE_ADMIN` and `ROLE_SUPER_USER`: home at `/admin`, taking priority when `ROLE_USER` is also present.
- Login/registration redirect to the appropriate home if already authenticated.
- Administrators opening `/` are redirected to `/admin`.
- Non-administrators opening `/admin` return to `/`.
- Email-verification pages remain public.

`roleAccess.ts` centralizes destination selection. `RequireAdmin` controls administrative navigation. These interface checks do not replace Symfony authorization or change backend permissions. The original card provided only an administrative shell; later beta work added administrative tools.

## Logout

Both homes offer translated Sign out. AuthProvider captures the candidate token, invalidates earlier requests, aborts active session checks, removes stored session data, and immediately clears private state. The protected route returns the user to `/login`.

It then sends `POST /api/logout` with Bearer. 204 confirms revocation; 401 means the session is no longer usable. Other errors retain local logout and show a translated warning that remote revocation was not confirmed. AbortController limits the request to 10 seconds. Logout is not automatically retried.

New logins/session checks are blocked during revocation. Repeated logout calls do not duplicate requests. An earlier `/api/me` or login response cannot restore authentication after logout. Unmount aborts active requests.

## Automated validation

The recorded run completed:

```bash
npm run lint
npm run test:run
npm run build
```

Result at that stage: 158 passing tests in 16 files, lint without errors/warnings, and a successful build.

`src/app/AppRoutes.protected.test.tsx` retains 22 cases with the real AuthProvider and a mocked API: anonymous access, restoration/waiting, administrative redirects including combined roles, regular-user access denial, login by role, expired restoration, 401, network retry, later mounting, public verification, logout for both profiles, remote errors, logout 401, and late response with duplicate logout.

From `frontend`:

```bash
npm run test:run -- src/app/AppRoutes.protected.test.tsx
```

## Outstanding scope and limits

Mocked tests and an actual Symfony integration were run, including browser review. The language preference was temporarily changed and restored, and test sessions were closed. Roles/passwords were not modified. Evidence and limits remain in [real session integration — Spanish](../testing/frontend-session-real.md).

Expiration is checked during restoration, after `/api/me`, and in an open session. Automatic pre-expiration renewal is integrated. Centralized 401 handling is available through privateRequest. Saving `interfaceLocale` with `PATCH /api/me/preferences` is integrated. Card 4's seven acceptance points are summarized at the end.

## Automatic renewal

`useSessionRenewal` schedules `POST /api/session/refresh` 60 seconds before expiration. Only one renewal request is active per tab; replacing the token preserves user, roles, and route. The updated token is saved in sessionStorage; failed storage falls back to memory with a warning.

Network errors, HTTP 429, and 5xx retry after at least 15 seconds while respecting Retry-After. Each request times out after 10 seconds. An independent timer ends the session when the current token expires, even while renewal is pending. Definitive errors, including 401, 403, and invalid responses, end the local session with a translated expiration message.

Focus, connectivity, or visibility recovery rechecks actual expiration. Language changes do not restart renewal; the next request uses the current language. Unmount, logout, or token changes cancel the previous cycle. Late responses cannot restore a closed session. No cross-tab coordination or automatic retries of other mutations are added.

Permanent coverage:

- `src/features/auth/hooks/useSessionRenewal.test.tsx`: 12 cases for scheduling, Bearer, concurrency, 401/403, network, Retry-After, timeout, expiration, focus, language, cleanup, and the next cycle.
- `src/app/AppRoutes.renewal.test.tsx`: 7 cases with AuthProvider and real routes for all three roles, persistence/memory, 401, open-session expiration, and logout with a late response.

Both use fake clocks and a mocked API, not real Symfony validation.

```bash
npm run test:run -- src/features/auth/hooks/useSessionRenewal.test.tsx src/app/AppRoutes.renewal.test.tsx
```

## Authenticated account language

User/admin selectors apply language immediately and call `authApi.updateInterfaceLocale`. PATCH sends only `{ interfaceLocale }`, never audio, subtitles, or other fields. After confirmation, AuthProvider updates only that user property while preserving roles and other preferences. It verifies returned account ID and language.

The selector is disabled while saving to avoid concurrent writes. Logout remains available. Errors are stored as translation keys; local language is retained and manual retry uses the selected language. Later restoration applies the language ultimately stored on the server.

Requests time out after 10 seconds. Logout, expiration, session rechecks, and unmount abort saving and invalidate responses. A 401 for the current token ends the session; if renewal replaced the token during PATCH, rejection of the old token shows a warning without discarding the renewed session. Writes are not automatically retried.

Public pages keep a local selector and do not send account preferences.

`src/app/AppRoutes.preferences.test.tsx` contains 12 cases for public pages, both profiles, immediate application, temporary disabling, preserving roles/audio/subtitles, error/retry, visible error translation, timeout, late logout, 401, concurrent renewal, and rejection of another account's response. `authApi.test.ts` checks exact body, endpoint, method, and headers. These use mocked APIs; real preference persistence was separately checked in browser/API as documented in the Spanish integration report.

```bash
npm run test:run -- src/app/AppRoutes.preferences.test.tsx src/features/auth/api/authApi.test.ts
```

## Private requests and 401 responses

`useAuth().privateRequest<T>(path, options)` attaches the current Bearer and language and returns HttpResult<T>. Options accept method, body, and consumer AbortSignal. The HTTP client retains its same-origin `/api/` restriction.

A 401 for the current token ends the local session and cancels other private calls, returning ApiError to the consumer. A 401 for a token replaced during the request preserves the renewed session and returns the error without retrying. 403 and network failures preserve the session. GET and mutations are not automatically retried.

Logout, expiration, session rechecks, and unmount cancel registered requests. Responses from a different session generation are discarded even if transport ignores cancellation. A consumer's signal retains its reason and does not cancel unrelated calls.

This behavior applies to APIs using privateRequest. Direct fetch/httpRequest calls and specialized authApi flows are not intercepted; restoration, renewal, preferences, and logout keep their own controls.

`src/features/auth/context/AuthProvider.privateRequest.test.tsx` retains 15 cases for headers/typed responses, anonymous state, current/old-token 401, cancellation of other calls, 403, network, logout/late responses, consumer/pre-aborted signals, unmount, POST/PATCH without retries, retained functions from another session, and rechecking. These mock fetch/authApi. Real 401/state cleanup was separately validated with AuthProvider.real.test.tsx.

```bash
npm run test:run -- src/features/auth/context/AuthProvider.privateRequest.test.tsx
```

## Evidence against real Symfony

Local browser, API, and AuthProvider validation against Symfony was completed. See the [real integration report — Spanish](../testing/frontend-session-real.md) for results, reproduction, and limits. The usual suite at that stage had 158 mocked tests; real integration is explicitly enabled and skipped by default. This later evidence complements the mocked checks above.

## Card 4 acceptance matrix

| Item | Evidence | Result |
| --- | --- | --- |
| 1. State and storage | AuthContext/AuthProvider/useAuth, sessionStorage.test.ts; no password storage | Met |
| 2. Restoration | AuthProvider.test.tsx, AppRoutes.protected.test.tsx, real browser reload | Met |
| 3. Real login and errors | LoginForm.auth.test.tsx, mapAuthError.test.ts, real login, Remember me removed | Met |
| 4. Protected routes | RequireAuth/GuestOnly/RequireAdmin, role-based homes, permanent tests | Met |
| 5. Session lifecycle | useSessionRenewal.test.tsx, AppRoutes.renewal.test.tsx, real logout/renewal | Met |
| 6. Authenticated language | AppRoutes.preferences.test.tsx, exact authApi.test.ts body, real persistence | Met |
| 7. Validation and documentation | 158 usual tests, 1 successful optional real test, lint/build and real report | Met |

Item 6 reflects the later decision to apply local language immediately, save only interfaceLocale, and show a translatable retryable error on failure. Remote confirmation is not required to update the interface. Saving disables the selector to avoid simultaneous writes.

The real account had ROLE_ADMIN and ROLE_USER; exclusive user and ROLE_SUPER_USER roles had mocked coverage. Accounts were not created/altered to extend that validation. Smart TV, production, catalog, and player tests were later work relative to this original record. Functional acceptance did not itself imply commit, push, or deployment.
