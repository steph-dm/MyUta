# Browser verification

Run from the checkout root in a new PowerShell process. See [the isolated verification commands](../../docs/RELEASE_VERIFICATION.md). Do not run these scripts against a personal database.

- `qa.ps1 browser` starts the local signed Google fixture inside the integration test and drives Chromium against the production frontend build. Authorization is intercepted. The provider never receives requests.
- `qa.ps1 record` checks a lost server response, a retry, four intentional saves on three machines, score focus, zero, retained variant and logout.
- `qa.ps1 matrix` needs AXE_JS_PATH pointing to axe.min.js and three Playwright browsers. It asserts the language after login and resets the disposable demo to Japanese. Chromium uses a CSP override to inject axe.
- `qa.ps1 smoke` runs Puppeteer against the guarded loopback project. It registers a unique synthetic account and revokes only its own session. Set CHROME_PATH and NODE_PATH as shown in the report. E2E_HEIC_FILE optionally names a synthetic example.heic. Screenshots stay under a new temporary directory. No database URL, account password override or direct SQL is accepted by the smoke script.
