# MyUta 2.0 handoff • 2026-12

- Branch `main` (starting baseline `706127a`). Keep all QA checks isolated from production databases and volumes.
- Disposable QA preview runs via `compose.qa.yaml` and `qa.ps1` on loopback (`http://127.0.0.1:3197`, PostgreSQL tmpfs on loopback `55471`). Verify with `pwsh -NoProfile -File qa.ps1 check <qa-project>`.
- Completed Google OIDC, migrations `006`–`008` (Google auth, recording retries, performance indexes), retries and repeat entry, explicit photo consent, library and repeated-take restore, full-stack security/performance hardening, mobile QA, updated docs, and CI/container hardening. Kept the original SVG and exported the installed icons from it.
- See [verification and limits](RELEASE_VERIFICATION.md) and [Google instructions](GOOGLE_SIGN_IN.md). Next steps are private authorized staging consent and edge-log checks, Android hardware and assistive technology testing, and deployment review. No credentials or live provider activity in this pass.
