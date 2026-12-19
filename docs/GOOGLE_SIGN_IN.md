# Optional Google sign-in

MyUta uses a server-side OpenID Connect flow. Password sign-in works without a Google project. A Google account is never required. No Firebase, Google API key, paid AI service or SMTP service is needed for sign-in.

## Configure privately

1. Create or select a dedicated MyUta project in [Google Auth Platform](https://console.cloud.google.com/auth/overview). Keep development and production isolated where possible. Use a dedicated OAuth client for MyUta rather than reusing credentials from another app.
2. Under Branding, set the app name MyUta, support and developer contact email, the original microphone artwork if desired, authorized domains, homepage and published privacy and terms links appropriate to your deployment.
3. Choose the Audience. Use External and Testing with explicit test users for a public app during validation. Use Internal only when access should be limited to your Workspace organization. Review Google's publishing requirements before leaving Testing.
4. Under Data Access request only `openid` and `email`. The user chooses their own display name and machine in Profile. There is no profile scope, offline access, or Google refresh-token store.
5. Under Clients, create a **Web application**. Add each applicable authorized redirect URI exactly. No wildcard, extra slash, backend port, or URL fragment. This server flow does not require a JavaScript client secret or browser SDK.

| Environment | Redirect URI |
| --- | --- |
| Vite or standard local Compose | `http://localhost:3000/api/auth/google/callback` |
| Local preview origin if separately configured | `http://127.0.0.1:3197/api/auth/google/callback` |
| Railway or another deployment | `https://YOUR-PUBLIC-FRONTEND-HOST/api/auth/google/callback` |

Replace the production placeholder with the actual frontend domain. The disposable QA script intentionally supplies no provider credentials. Never enter a real Google account in the demo.

6. Set **GOOGLE_CLIENT_ID** and **GOOGLE_CLIENT_SECRET** privately on the backend. For Compose use the private root environment file. For separate local development use the backend environment. Use Railway service secrets in production. Never put either value in Vite, Git, logs, screenshots or chat.
7. Set **FRONTEND_URL** to just the frontend origin shown above and **CORS_ORIGINS** to the exact allowed origin or comma-separated origins. Use HTTPS in production and `APP_ENV=production`. Plain HTTP is accepted for localhost or 127.0.0.1 only in development. Keep **JWT_SECRET** random, at least 32 bytes, and shared across replicas. Set **TRUSTED_PROXIES** and nginx **REAL_IP_FROM** to the actual trusted proxy ranges. Avoid exposing backend and PostgreSQL ports publicly.
8. Back up first, apply migrations 006 and 007, then release matching backend and frontend builds. The backend picks up secret changes on restart. Verify both new and old instances agree during rollout. Test that wrong or missing state returns a short clean redirect and never an SPA response.

## Account behavior

Choose Sign in with Google on Login or Register. The first successful visit opens Profile with the temporary display name Singer. Edit your name, preferred machine and language there. Existing Google users return to an allowlisted destination. A Google email change never updates the recovery email.

For a password account, sign in first and open Profile → Sign-in methods. Enter the current password and choose Connect Google. The link operation rotates the current session. A matching email alone cannot link accounts. A Google subject can belong to one user only.

For a Google-only account, choose Verify with Google. Select the same Google account. The replacement session can authorize one sensitive change within three minutes. Add a password, change email or confirm account deletion. Repeat verification after a failed or expired attempt. A new Google authorization verifies control of the selected Google session. Google may reuse its existing sign-in and does not guarantee a password challenge. Dual-method accounts use their password for sensitive changes. Disconnecting requires the password and ends every session.

The original address is retained separately from the external identity. MyUta does not mark it independently confirmed just because Google reported it verified. Confirm the current mailbox before relying on recovery. With SMTP configured, the new address must be verified. Without SMTP, MyUta's existing immediate, unverified email change behavior remains. Password reset never provisions a password for a Google-only account.

## Security and operations

The browser posts to `/api/auth/google` with the normal client header. Anonymous status discloses one boolean. Password confirmation, IP limits and a live session protect linking and disconnect. The only provider callback is GET on the exact callback path. PostgreSQL stores a state digest, nonce and S256 verifier for ten minutes. A path-scoped HttpOnly Lax cookie binds the state to this browser. Production cookies are Secure. A matching request is consumed with DELETE RETURNING before exchange, including denial. Starting a second request in the same browser supersedes its cookie. Retry from the original tab.

The API pins Google endpoints, uses discovery and rotating JWKS, enforces RS256, client audience, authorized party when supplied, validity, nonce, subject and verified email. It stores the canonical issuer and stable subject. Validated tokens are discarded. PostgreSQL transaction locks serialize identity races. The normal signed session cookie is issued only after commit. Expired request cleanup runs in batches of 500 with session maintenance. Rate limits remain per process. Apply shared edge limits across replicas.

The callback uses no-store, no-referrer and a 303 to a fixed local path. The service worker excludes the namespace. nginx suppresses callback access and error logs, and Vite scrubs proxy failures. Do the same on the public edge, APM, traces and Railway. Do not log full URLs, incoming bodies, cookies or provider exceptions. OAuth necessarily transports a short-lived code and state to the callback. Check the browser history and all upstream logs during real verification.

## Troubleshooting and recovery

- Missing button means disabled, partial configuration, invalid origin or a failed capability request. Check the backend warning and the POST status, never print the secret. Incorrect credentials cannot be detected until exchange.
- For redirect mismatch compare scheme, host, port, case and exact path. Use the same hostname throughout. Check proxy routing, cookies, clock synchronization, DNS and outbound HTTPS access to Google discovery, token and key services.
- For cancellation, expired state, provider error or an occupied address, retry from the application. If you have a password account, use it and explicitly connect. Never merge by email or change ownership by editing the subject.
- Before disabling, privately check the count with `SELECT count(*) FROM users WHERE password_hash IS NULL`. Have Google-only users add passwords first. Disable both credentials together and restart all backends. Keep identity rows. Existing sessions may continue until revoked. Restore the same client configuration to recover provider sign-in.
- For secret rotation, create a replacement secret on the same client, update the secret manager and replicas, verify a new flow, then retire the previous secret. For compromise invalidate pending requests and sessions under an approved incident procedure.
- A dual-method user can use a password or configured mailbox recovery. Without SMTP, use a still-available method. A Google-only user who cannot sign in must recover access through [Google Account Recovery](https://accounts.google.com/signin/recovery) or wait for the operator to restore the provider. There is no email-only override.

## Acceptance check

Run the isolated [verification commands](RELEASE_VERIFICATION.md) first. The mock browser intercepts authorization and the test binary redirects discovery, JWKS and exchange to a local fixture. The screenshots depict MyUta controls only. There is no configurable test issuer in production.

With separate authorization, use approved test accounts on a private staging deployment. Check consent wording and scopes, denial, retry, registration, browser Back, mobile browser return, logout and repeat login. Link a different password account, verify its library, add a password to the first account, disconnect and sign back in. Check a second browser after revocation. Inspect redacted proxy logs and browser storage. Verify downtime behavior and secret rotation before publishing. Real consent, provider outages and the public edge remain unverified.

See [Google OIDC](https://developers.google.com/identity/openid-connect/openid-connect), [web server authorization](https://developers.google.com/identity/protocols/oauth2/web-server), [branding](https://developers.google.com/identity/branding-guidelines) and [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html).
