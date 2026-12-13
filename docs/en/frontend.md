**Language / Idioma:** [English](frontend.md) · [Español](../frontend.md)

# Streamix frontend foundation

[Installation guide](../../README.en.md) · [Validation — Spanish](../testing/frontend.md) · [Authentication contract](api/authentication.md)

Beta revision: December 12, 2026. Covers the current catalog, administration, player, and information pages.

## Technology and structure

React 19, TypeScript 6, Vite 8, React Router 8, and Tailwind CSS 4. Vitest, jsdom, and Testing Library support tests rather than runtime product functionality.

```text
frontend/
  packages/player/src/  Reusable player components and styles
  src/
    app/                Providers and route definitions
    features/
      auth/             Account access and email verification
      admin/            Catalog administration and processing
      home/             Catalog and series detail
      account/          Preferences and active sessions
      playback/         Watch page and progress synchronization
      uploads/          Upload queue retained during navigation
      info/             About, release notes, terms and privacy
    shared/             API clients, components, layouts and public configuration
    i18n/               Typed Spanish/English messages and formatting
    styles/             Shared motion styles
    main.tsx            React entry point
```

The beta also includes features/admin, features/home, features/account, features/playback, features/uploads, and features/info. The verification-result page remains directly under features/auth; moving it to pages requires updating imports. CatalogLayout and AdminLayout provide the specialized browsing and administration shells; AppLayout remains a shared layout.

## Ubuntu/WSL startup

Use Ubuntu's Node and npm through nvm, not npm under /mnt/c/Program Files. The validated Node version was 24.21.0.

```bash
cd ~/streamix/frontend
source ~/.nvm/nvm.sh
nvm use default
npm ci
npm run dev
```

npm ci installs package-lock.json versions. Vite uses http://localhost:5173 with strictPort: true. If occupied, stop the known other instance with Ctrl+C before starting; do not change the port without updating Symfony's FRONTEND_URL.

| Command | Purpose |
| --- | --- |
| npm run dev | Development |
| npm run lint | ESLint |
| npm run test | Interactive Vitest |
| npm run test:run | Run the suite once |
| npm run build | TypeScript checks and dist build |
| npm run test:e2e | Full isolated Chromium, Symfony, MySQL, and Mailpit workflow |
| npm run preview | Local dist preview, not a production server |

build regenerates dist and build caches without modifying source.

## Routes and providers

AppProviders mounts I18nProvider, BrowserRouter, and AuthProvider. AppRoutes defines:

| Route | Behavior |
| --- | --- |
| /login | Symfony-connected login; redirects authenticated users to their role's home |
| /register | Guest registration |
| /verify-email/pending | Instructions to check email |
| /verify-email/unverified | Temporary context and explicit resend confirmation |
| /verify-email | Result through result and locale |
| / | Private user home; administrators redirect to /admin |
| /account | Authenticated account and session management |
| /series/:seriesId | Show information, seasons, and episodes |
| /watch/:videoId | Full-page player |
| /admin | Private home for ROLE_ADMIN and ROLE_SUPER_USER |
| /admin/series | Administrative show list |
| /admin/series/new | Create a show |
| /admin/series/:seriesId/edit | Edit a show |
| /admin/tags | Tag management |
| /about | Public information page; retains the role's layout when signed in |
| /release-notes | Public current-release page; available from the profile menu |
| /terminos | Public terms of use in the selected language |
| /privacidad | Public privacy notice and installation contact |
| Any other route | Not found |

Pages use Link; verification results use useSearchParams. AuthProvider validates sessions through /api/me, restores on reload, renews tokens, and handles logout. RequireAuth and RequireAdmin protect navigation without replacing backend permissions. See [sessions and roles](frontend-session.md).

Result parameters grant no access. Symfony validates the signed link and redirects; see the authentication contract.

## Symfony connection

vite.config.ts proxies to http://localhost:

- /api: Symfony API.
- /.well-known/mercure: hub through Nginx.
- /uploads: posters and thumbnails.

The backend must be running. An unauthenticated GET /api/series returns 401 both directly and through Vite; this verifies transport, not a signed-in session.

Vite's server proxy works during development only. npm run preview and build do not automatically provide it. A production deployment must separate API, Mercure, and media routes from static frontend delivery and serve index.html for SPA routes such as /login and /verify-email. That production deployment has not been implemented or validated in this local setup.

FRONTEND_URL belongs to the backend and points to http://localhost:5173 locally. Never put JWT secrets, passwords, or Mercure keys in VITE_ variables or client files.

## HTTP client and authentication adapter

httpClient restricts destinations to same-origin /api/ paths. It sends JSON, Accept-Language, and optional Bearer, preserves same-origin cookies, and handles logout 204 without JSON parsing. ApiError exposes kind, status, code, fieldErrors, and retryAfterSeconds.

HTTP errors preserve their status even if the server returns HTML. Network failures are distinct from 401; cancellation retains its original error. Mutations are not automatically retried.

authApi defines login, register, me, updatePreferences, refresh, logout, and resendVerification. It checks response status/structure without storing tokens, navigating, or authenticating by itself. Login uses the provider; registration uses its adapter. AuthProvider connects restoration, renewal, logout, and updateInterfaceLocale. New private APIs should use privateRequest.

## Components, languages, and effects

AuthLayout shares a static background, branding, and card. AppLayout accepts content, navigation, and actions with a skip link. FormField associates labels, help, and errors; PasswordField preserves value/name when visibility changes; Button defaults to type=button and can disable interaction while loading.

Authentication and not-found screens use global es/en resources, selectors, and message keys. See [languages](i18n.md) for priority, formatting, extension, and account integration. [Language validation — Spanish](../testing/i18n.md) retains historical evidence, and the [bilingual report — Spanish](../testing/bilingual-access.md) describes integrated coverage.

motion.css uses 140 ms color/border transitions and 200 ms opacity/translateY entry effects. It respects prefers-reduced-motion and data-effects=reduced. No animation library was added. Shadows are static; some legacy styles retain glow.

Tailwind 4 requires modern browsers. Tests and desktop previews do not certify Smart TV compatibility, remote-control navigation, or performance. Future adaptation requires target-browser and hardware testing.

## Original acceptance record

Cards 2–6 completed the foundation, languages, sessions, registration, and verification. Card 7 added a reproducible workflow without personal accounts: the [bilingual validation — Spanish](../testing/bilingual-access.md), using isolated Chromium, Symfony, MySQL, and Mailpit, screenshots at four sizes, and keyboard review.

The October record reports 207 passing Vitest tests with one optional personal integration skipped, plus 47 PHPUnit tests and 366 assertions. These are dated results, not current beta totals. Commands and limits remain in that report.

Page focus, legal content, catalog/player, production, and Smart TV were outside that original block. Later beta work added catalog/player features; the original basic keyboard review is not a complete accessibility audit.

## Administrative dashboard

/admin provides a responsive layout, native mobile navigation dialog, account menu, and authenticated language selection. The original layout stage left metrics, tasks, search, and editing unconnected. Later implementation connected statistics, processing monitoring, and content administration. Refer to the [main beta guide](../../README.en.md#accounts-and-administration) for current features and [original layout tests — Spanish](../testing/admin-dashboard.md) for that stage's evidence.

## Platform information and version

The shared footer retains /about, a link to the main GitHub manual, © 2026 Streamix, and the version number. This release (/release-notes) appears in catalog and administration profile menus below Manage account and before the language selector. Both pages are also accessible before login; authenticated readers retain the catalog or administration header/navigation for their role.

The visible version comes from frontend/package.json through frontend/src/shared/config/release.ts. The initial beta is 0.1.0-beta.1; keep package-lock.json synchronized when changing it. The player has no footer.

Both pages support Spanish and English. Available and planned features are separated; custom themes, recommendations, and My list remain planned.

## Home catalog

Continue watching hides its scrollbar and provides arrows when cards overflow. Navigation wraps from the final edge to the first and vice versa; touch scrolling remains available. The paginated catalog below the search customizer reuses search-result cards and controls. Page-only navigation preserves the banner and Continue watching.

The API, not client-side display filtering, enforces publication and NC-17 visibility. The personal catalog requires a published show and at least one published season. Administration retains independent access rules. See [catalog validation — Spanish](../testing/user-catalog.md).

## Terms and privacy

Public routes /terminos and /privacidad use InfoLayout and Spanish/English legal resources. Registration opens both documents in a new tab to preserve the form; they are also available in the footer.

frontend/.env.example documents VITE_INSTANCE_OPERATOR and VITE_INSTANCE_CONTACT_EMAIL. These values are public and require a Vite restart or a new build. Text describes standard data handling; each operator must complete their identity, contact, providers, and retention details. Checkbox acceptance remains local to the form; no API consent storage was added.
