# MyUta 2.0 verification • 17 December 2026

**Disposition — local candidate, live provider and deployment acceptance pending.** No commit, push, deployment, external email, real Google account, personal database or paid provider was used.

## Checkout and scope

| Role | Scope | Starting HEAD |
| --- | --- | --- |
| Target repository | `MyUta` (`main`) | `706127a4c42e3dd04273ad2728ce959a3eb9d514` |

Started from a clean `main` branch equal to `origin/main` (ancestor `b627b09`, migration `005`, domain registry, K-STAGE, `logReview`, `setSongGoal`, and `mergeArtists`). Existing normal containers and unrelated local services were left untouched. License and original microphone SVG are unchanged. The installed-app and Apple touch PNGs were exported directly from the original SVG at 192 and 512 pixels.

The 2.0 baseline already had a transactional record operation, a machine registry including home K-STAGE, per-machine history, server totals, paginated queries, a persistent player and signed server sessions. Retained these contracts and added repeat-entry support ("Save & sing again"). The picker still uses Apollo cache-and-network on first watch and cache-first subsequently. Opening a picker can issue a background request. No promise of offline freshness.

## Changes and evidence

- [Dashboard before](qa/before-dashboard.png) and [after](qa/after-dashboard.png). At 390 px each machine now has one line group with its own count, mean and best. The demo's 30 DAM, 21 JOYSOUND and 2 K-STAGE observations remain separate. The recent section moved upward. Averages are per machine and still include variants within that machine. Compare matching difficulty before drawing conclusions.
- [Recording before](qa/before-kstage.png) and [after](qa/after-kstage.png). Three 44 px high choices fit one row. Arrow keys move between choices. **Save & sing again** keeps artist, song, date, machine, key and variant, clears the other take fields and returns focus to the score. A pending UUID survives a lost response in the open form. A deliberate repeat gets a new one. The guarantee ends when the form is discarded or its row is deleted. It requires browser randomUUID support. Older clients without the optional field retain the previous semantics.
- [Login before](qa/before-login.png), [provider disabled](qa/after-login.png), [Japanese mock](qa/mock-login-ja.png) and [English mock](qa/mock-login-en.png). [Google-only](qa/mock-google-profile.png), [connect](qa/mock-connect.png) and [linked](qa/mock-linked.png) show synthetic MyUta controls. These are not Google consent screenshots. See [private settings, journeys and recovery](GOOGLE_SIGN_IN.md).
- [Profile before](qa/before-profile.png) and [after](qa/after-profile.png). Demo email masked. The profile and landing header now wrap at narrow widths. Real desktop dashboard captures replace the old preview and appear on the localized landing page.
- Choosing a photo attaches a local preview. A separate button names Anthropic before transfer. Preserve a selected song and typed notes. Shared files use cryptographically random handles. Retrieval checks age and consumes the cache entry once. Abandoned shares can stay in browser Cache Storage until another share or retrieval triggers cleanup. A one-hour age check prevents late retrieval. No claim of guaranteed timed erasure.
- Version 2 JSON gains unreviewed songs, empty artists and UTC creation instants. Reviews preserve a calendar date, distinct from creation time. JSON also carries goals, favourite artists and songs, machine, issues, variant, notes, details, genres and URLs. Profile metadata is informational. CSV adds creation time and JSON score details per take and remains a take-only format. Neither imports credentials, identities, sessions or ownership. The legacy RFC 3339 conversion retains the original UTC day rule. Generated-video provenance and original row IDs are not preserved. Conflicting goal values follow the existing upsert rule.
- Previously, an existence check could collapse repeated takes with the same score. The import now counts normalized observations in the destination before inserting batches. Two identical rows restore twice and a second import skips both. Matching ignores creation time and compares song, day, score, machine, key, variant, issues, notes and details. Separate files with otherwise identical observations can overlap. This is merge-by-count, not synchronization. Structurally malformed files fail. Valid rows in a partially invalid legacy file can be imported with row errors. Database failures roll back the transaction. The 10 MiB file limit still applies even below 10,000 takes. Large, long-note exports may exceed it.

## Checks

| Check | Observed result | Boundaries |
| --- | --- | --- |
| Baseline | Go unit and PostgreSQL integration suites passed. Vitest 46 passed. Production containers logged in with 53 takes, 33 songs and 15 artists. | Windows locale and precompression scripts produced a doubled drive letter. Fixed with fileURLToPath. Baseline local Go 1.26.0 scan reported 42 reachable standard library findings. npm reported one moderate i18next advisory. |
| Final Go | 35 top-level unit tests, 43 including subtests. Integration-tag run 45 top-level, 62 including subtests, zero skips and failures. Vet and golangci-lint clean. | Integration includes unit tests. Linux Go 1.26.12 race integration passed, including the app package in 111.397 s. The later rollback test was run without race instrumentation. |
| Google | Local RSA-signed ID tokens, discovery, rotating JWKS, PKCE, callback cookies and real PostgreSQL. English and Japanese Chromium login, fresh verification, add password, disconnect, password login, explicit reconnect and return via Google passed. | Provider requests are intercepted in the test binary. No test-issuer environment switch. No real consent. Timeout test cancels an in-flight request. |
| Negative coverage | Denial and retry, replay, expired or duplicate state, wrong browser, logout during link, changed email, occupied address, signature, issuer, audience, authorized party, missing subject, expiry, nonce, unverified mailbox, provider errors, missing proof, last method, concurrent signup and link. | TestGoogleFlow and TestGoogleOrigin. Rate limits are process-local. A combined fixture hit HTTP 429 during development. An early migration test also caught a missing Bun session field. Both were fixed. Browser and protocol scenarios now run separately. |
| Contracts and frontend | Repeat generation returned identical hashes for gqlgen resolver, model, executable and Apollo operation files. TypeScript, ESLint, Prettier, English and Japanese checks passed with 449 keys across 91 checked files. Vitest 48 passed across 10 files. | No fine-grained vendor split. A large chunk warning remains. Vite 7.3.8 production build and precompression succeeded. The previously broken chunk grouping was not reintroduced. |
| Dependency checks | Production npm audit zero findings. Go 1.26.12 govulncheck zero reachable findings. | One affected imported package and 20 affected required modules without a detected call path. No independent image CVE scan or signed provenance attestation. |
| Browser matrix | Chromium, Firefox and WebKit. Japanese light and English dark. Landing, login, dashboard, K-STAGE dialog and Profile at 320, 375, 390, 430, 768, 1024, 1280, 1440 and 844×390 landscape. 270 page/viewport checks, zero document overflow or observed page/HTTP errors on the corrected run. | 844 px height for portrait/desktop. CSS emulation. Not a full cross-product of themes and languages. The matrix blocks service workers. |
| Accessibility | axe-core 4.14.1 in Chromium at 390 px on the ten page/locale combinations. Zero violations for the selected WCAG A/AA tags. Fixed unnamed genre buttons, small linked rows, avatar and machine contrast, narrow header and JOYSOUND badge overflow. | CSP bypass for axe injection only. Keyboard Escape, Enter and score focus tested. No external screen reader, physical Android or native browser 200% zoom certification. |
| Recording and retries | Chromium 375×812. Aborted the response after the server committed. Unchanged retry returned one take. Four intentional saves plus one setup take yielded five records including zero and two identical 92.375 K-STAGE Hard takes. Logout everywhere cleared access. | TestRecordingRetryIsolation checks simultaneous submissions, changed payload rejection and tenant boundaries. No crash injection inside PostgreSQL. |
| Library and portability | Integration covers goals, artist merge, tenant checks, password reset and verification with a mailbox fixture, old headers, legacy JSON, formula escaping, JSON/CSV fresh accounts, exact same-instant repeats, multiline notes and zero details. | Full destructive and edit journeys were not manually replayed on every browser. |
| Large import | 5,100 synthetic takes, 1,155,517 bytes. First upload 467 ms, repeat 70 ms with 5,100 duplicates. Export 1,844,286 bytes, reimport 90 ms with 5,100 duplicates. A 10 MiB plus one byte upload returned an application error. | One local run. Pagination at offset 5,075 and dashboard totals both reported 5,100, with 1,700 on each machine. No load-test SLA. |
| Chromium smoke | 13/13 passed including new song creation, K-STAGE, lazy chart, deep-link login, language persistence, both share formats, expiry, mobile menu and public 404. No console or network problems reported. | An earlier run missed the genre selection and the dependent chart timed out. An interim assertion expected the genre name in a count label. The final script waits for stable controls and verifies the count change and selected machine. It registers a fresh synthetic user and revokes only that session. |
| PWA | [PNG share preview](qa/share-preview.png) from a real registered Chromium worker was attached locally, the query disappeared, the cache was empty and a callback bypassed Cache Storage. | Chromium initially omitted the HEIC media type. The worker now checks the file signature for generic or missing types. A synthetic HEIC converted to JPEG and decoded at 192×192. Simulated multipart navigation and synthetic files. The helper uses the microphone icon as a harmless fixture. |
| Operations | Both Dockerfiles built. nginx, backend and PostgreSQL healthy. Fresh project and a separate migration from baseline 005 exercised. Disabled capability returned only enabled false. Missing CSRF header yielded 403. Invalid callback gave 303, no-store, no-referrer, clean login URL. | Synthetic canary absent from backend and nginx logs. No access to Railway ingress, WAF or remote monitoring logs. CI workflow edited and equivalent checks run locally, no hosted workflow execution. |

## Measurements and recovery rehearsal

Fifty warm requests per query after five warmups, direct loopback HTTP to separate Docker builds from the target Git baseline and the modified backend against the same disposable seed, upgraded in place. Bytes are decoded response bodies. Numbers are directional, collected before the last UI and proof-argument edits. The new per-request PostgreSQL session lookup favors immediate revocation over a ten-second positive cache.

| Query | Baseline median / 48th of 50 ms | Updated median / 48th of 50 ms | Bytes before / after |
| --- | --- | --- | --- |
| Dashboard totals and per-machine statistics | 3.47 / 4.39 | 4.69 / 6.83 | 341 / 341 |
| 25 recent takes with nested song and artist | 8.71 / 9.78 | 9.67 / 11.82 | 4,191 / 4,191 |

The second figure in each cell is the 48th sorted observation, in milliseconds. PostgreSQL 16 EXPLAIN ANALYZE on [the fixture](qa/fixtures.sql) found a date index scan for the first 25 takes in 0.089 ms. K-STAGE by score used a sequential scan and top-N heapsort in 1.111 ms for 1,700 matches. No speculative score index added. The existing pool allows 20 open and five idle connections per replica. Account for that multiplier, batch traffic and migration connections before scaling. Request loaders and GraphQL limits remain in place. The nested query timing does not prove a constant SQL count for every resolver.

A custom-format dump with session, token and pending-request data excluded restored into a fresh copy. Counts for synthetic accounts were 0, 1, 12, 90 stale, 365 and 5,100. A second recovery copy retained two synthetic Google identities including one passwordless account and all 5,621 takes. Two session rows and one pending request became zero. The source had no active mail tokens. TestGoogleRollbackGuard confirmed that 006 Down failed with a passwordless account, preserved the mapping on failure, and succeeded after a password was provisioned. Reapplying migrations preserved the password hash. See [upgrade constraints](upgrades.md). No personal database was inspected or restored.

## Environment health

This inventory describes the isolated runtime. Deliberately did not inspect any private environment, deployment dashboard or normal database.

| Integration | Need | QA state and observed evidence | Operator action |
| --- | --- | --- | --- |
| PostgreSQL 16 | Required | Healthy, clean start and upgrade tested, tmpfs at loopback 55471 | Use durable managed storage, TLS, backups and pool sizing for real data |
| Session signing | Required | Random per QA run, existing signed HttpOnly Lax cookie and DB revocation exercised | Keep a private, stable high-entropy JWT_SECRET across all real replicas. Use production Secure cookies |
| CORS_ORIGINS | Required in production | Exact QA origin, same-origin browser requests and CORS tests | Use the real frontend allowlist |
| Proxy trust | Deployment dependent | QA nginx overwrites forwarded IP. Client-IP tests passed | Set REAL_IP_FROM and TRUSTED_PROXIES narrowly. Check real chain and rate limits |
| Public origin | Required for Google and email | FRONTEND_URL is the QA origin. Invalid origins and partial provider configuration tested | Set a matching public HTTPS origin |
| CSRF and GraphQL | Required | X-MyUta-Client enforced. Depth 10, root fields 15, complexity 2,000. POST, alias/limit and auth tests passed | Keep limits, review SQL costs at real scale |
| Google client and redirects | Optional | Credentials absent on preview. Mock token and browser journeys passed | Configure a dedicated client and exact redirects privately. Verify real consent, cancellation and edge logging |
| SMTP | Optional | Absent. Mailbox fixture covers reset and verification | Configure sender and relay privately and test deliverability before relying on recovery |
| YouTube | Optional | No API key. Search disabled. Quota and error handling fixtures passed | Check real quotas, video availability, autoplay and player overlays separately |
| Anthropic | Optional | No key. Model default claude-haiku-5-5. Mock extraction and explicit transfer tested | Verify model entitlement, pricing, data handling and accuracy with approval |
| Umami | Optional | Build identifiers absent. Sensitive handoffs skip initialization | Review consent, allowed origin, referrers and retention before enabling |
| nginx | Required in container stack | Unprivileged runtime, health, SPA, GraphQL, callback and static assets tested | Recheck TLS and upstream query redaction |
| Railway | Optional hosting | Deployment guide reviewed. No project inspected or changed | Confirm public hostname, private routing, health probes, trusted ranges and secrets |

## PowerShell runbook

Use PowerShell 7.4 or later, Docker Desktop, Git, supported Go, Node and Python. The Windows run used PowerShell 7.7, Python 3.13, npm 11.3 locally and isolated npm 11.21.3 for install. The frontend image uses Node 22 and npm 11.21.3. Local Node 24.0.1 emitted engine warnings, so prefer a supported patched Node 22 or 24. Run each qa.ps1 invocation in its own process as shown.

```powershell
Set-Location -LiteralPath '<repo-root>'
git status --short --branch
git rev-parse HEAD origin/main
# Existing isolated preview only
$qa = '<qa-project>'
pwsh -NoProfile -File .\qa.ps1 check $qa
```

Preview [http://127.0.0.1:3197](http://127.0.0.1:3197) uses the synthetic `taro.tanaka@example.com` / `Demo-karaoke-2026`. Services are `<qa-project>-web-1`, `<qa-project>-backend-1` and `<qa-project>-db-1`. The API is private. QA runs with development HTTP cookies and production frontend assets. No Google button appears until configured in a separate environment. The disposable database disappears on container stop. Never store personal work there.

```powershell
# Only when retiring the preview. Checks project labels, path, port and DB first.
pwsh -NoProfile -File .\qa.ps1 stop $qa

# Fresh isolated demo after freeing the fixed QA ports
$qa = 'utaqa' + [guid]::NewGuid().ToString('N').Substring(0,8)
$qa
pwsh -NoProfile -File .\qa.ps1 start $qa
pwsh -NoProfile -File .\qa.ps1 check $qa
pwsh -NoProfile -File .\qa.ps1 test $qa
pwsh -NoProfile -File .\qa.ps1 race $qa
pwsh -NoProfile -File .\qa.ps1 rehearse $qa
```

Use a clean checkout environment without backend/.env or frontend .env files for these tests. The QA runner uses an explicit empty Compose environment file, fixed loopback bindings, fresh credentials and a separate database role. It checks project ownership and emptiness before seeding. It never runs a Makefile target. Refresh rebuilds both images and rotates disposable signing material, requiring a new login.

```powershell
$env:GOTOOLCHAIN = 'go1.26.12'
Push-Location -LiteralPath backend
go mod tidy
go tool gqlgen generate
go test -count=1 ./...
go vet ./...
golangci-lint run
go run golang.org/x/vuln/cmd/govulncheck@latest ./...
go build ./cmd/server ./cmd/migrate
Pop-Location
Push-Location -LiteralPath frontend
npx.cmd -y npm@11.21.3 ci --no-audit --no-fund
npm.cmd run check
npm.cmd run build
npm.cmd audit --omit=dev
Pop-Location
git diff --check
pwsh -NoProfile -File .\qa.ps1 refresh $qa
```

The browser checks need Playwright for Python and Chromium, Firefox and WebKit. Install tools in a disposable directory if missing. The in-session browser tools were already present except Firefox. The PowerShell package bootstrap below is provided for reproduction, not a tested clean-machine installer.

```powershell
$tools = Join-Path ([IO.Path]::GetTempPath()) ('utaqa-tools-' + [guid]::NewGuid().ToString('N'))
python -m venv $tools
$env:PATH = (Join-Path $tools 'Scripts') + ';' + $env:PATH
python -m pip install playwright==1.58.0
python -m playwright install chromium firefox webkit
npm.cmd install --prefix $tools --no-audit --no-fund axe-core@4.14.1 puppeteer-core@24.43.1
$env:NODE_PATH = Join-Path $tools 'node_modules'
$env:AXE_JS_PATH = Join-Path $env:NODE_PATH 'axe-core\axe.min.js'
$env:CHROME_PATH = python -c 'from playwright.sync_api import sync_playwright; p=sync_playwright().start(); print(p.chromium.executable_path); p.stop()'
pwsh -NoProfile -File .\qa.ps1 browser $qa
pwsh -NoProfile -File .\qa.ps1 record $qa
pwsh -NoProfile -File .\qa.ps1 matrix $qa
# Optional E2E_HEIC_FILE must be a synthetic example.heic
pwsh -NoProfile -File .\qa.ps1 smoke $qa
```

Normal startup below is for a deliberate operator upgrade only, after backup, configuration and review of both migrations. This command was **not run**. Do not use it for testing. Never run seed against the normal stack.

```powershell
Set-Location -LiteralPath '<repo-root>'
docker compose --env-file .env -f docker-compose.yml -p myuta up -d --build
```

## Release risks and follow-up

1. **Before provider activation**, verify the real client, Google account selection and cancellation, secret rotation, TLS, cookies and upstream query redaction. User sessions can be revoked promptly, but an open Google session can authorize a new proof. This is not guaranteed step-up MFA. Confirm Google-only recovery arrangements and actual support processes.
2. **Before general rollout**, run a production-sized migration and restore rehearsal on an authorized copy. Measure locks, worst-case uploads, password hashing pressure, overall memory and connection limits under concurrent traffic. The new import snapshot scales with the existing account. An auth callback depends on provider availability. A new browser navigation for Google can lose an in-memory draft.
3. **Device and provider acceptance** remains open for real Android installation and share, rotated camera images, real OCR, YouTube player controls and overlays across routes, SMTP delivery, external screen readers, browser zoom and offline reconnect outside the tested retry. Validate deep links with arbitrary detail routes, browser history and proxy logs. OAuth destinations currently allow only the main app sections.
4. **Coverage limits** include the old UI comparison, every chart, sort and bulk-selection combination, cross-device Apollo cache transitions, all malformed backups and every destructive interaction in all engines. Provider stubs and API tests do not establish those UI outcomes. GitHub Actions steps are pinned to full commit SHAs; container base images still use version tags rather than immutable digests until digest pinning is adopted under a maintained update process.

## Implementation references

- Google's [OIDC claims](https://developers.google.com/identity/openid-connect/openid-connect), [server flow](https://developers.google.com/identity/protocols/oauth2/web-server), [button guidance](https://developers.google.com/identity/branding-guidelines) and [OAuth Security BCP](https://www.rfc-editor.org/rfc/rfc9700.html) informed the stable subject, fixed callback, PKCE, account chooser and localized controls.
- [OWASP ASVS 5](https://owasp.org/www-project-application-security-verification-standard/), [session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [GraphQL controls](https://cheatsheetseries.owasp.org/cheatsheets/GraphQL_Cheat_Sheet.html) informed rotation, revocation, CSRF and query limits. These checks are not certification.
- [Go security](https://go.dev/security/), [Go releases](https://go.dev/doc/devel/release) and [GHSA-6jcc-5g8w-32mx](https://github.com/advisories/GHSA-6jcc-5g8w-32mx) informed Go 1.26.12 and i18next 26.3.4. The server uses go-oidc v3.22.0, oauth2 v0.38.0, go-jose v4.1.8, gqlgen v0.17.88 and Bun v1.2.17.
- [PostgreSQL 16 locks](https://www.postgresql.org/docs/16/explicit-locking.html), [GitHub Actions security](https://docs.github.com/en/actions/reference/security/secure-use), [Docker build practices](https://docs.docker.com/build/building/best-practices/), [WCAG 2.2](https://www.w3.org/TR/WCAG22/) and [Anthropic models](https://platform.claude.com/docs/en/models/overview) informed transaction-scoped locks, read-only workflow permissions, container review, target size and model checks.
