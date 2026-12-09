# Closed-beta identity operations

Status: implementation branch; the selected Clerk development instance is provisioned and verified for native admission rendering and anonymous denial. Production identity/DNS/SSL/mail-domain configuration is verified; see the production activation checkpoint (private, not in the public repository) for current image delivery, runtime and outstanding human acceptance. Development activation evidence (private, not in the public repository) records the local settings. Clinical behavior is unchanged by this authentication integration. Cases carry no patient identity (decision of 2026-10-26).

## Provisioning and admission

Gaffer selects the intended Clerk application and separate development/production instances. Do not bootstrap a role from a mailbox or share a demo password. In the Clerk Dashboard enable **Waitlist** access mode, email registration and email OTP sign-in. Disable open registration, passwords, social providers and Organizations. Set `/apply`, `/sign-in`, `/sign-up`, `/onboarding` and the exact production application origin; redirects after sign-in and registration are fixed by the application. Enable required legal acceptance with the marketing site's `/ketentuan/` and `/privasi/` URLs. Confirm the sender domain/DNS and native email templates/delivery in Clerk. Clerk's invitation may already verify email ownership; do not add an invented OTP stage.

### The waitlist page `/apply` (2026-11-22)

`/apply` renders Clerk's `<Waitlist/>` inside the same branded `AuthFrame` as `/sign-in` and `/sign-up`; the root layout passes `waitlistUrl="/apply"` to `ClerkProvider`. In Waitlist mode an uninvited visitor who opens `/sign-up` is sent by Clerk to that URL, so `/apply` must never redirect back to `/sign-up` (it did until 2026-11-22, which could loop). The form takes an email address only; after joining, Clerk returns the visitor to the marketing website. Without Clerk configured the page shows the same "Layanan akses belum tersedia" notice as the other admission pages. Set the Dashboard's waitlist path to `/apply` as well, so links Clerk builds itself (emails, Account Portal) agree with the application.

Manual check with a fresh email that has never been used on the instance: open `/apply` signed out, join, and confirm the success message and the return to the website; confirm the entry appears as pending under Waitlist in the Dashboard; open `/sign-up` signed out and confirm it lands on `/apply` with no loop; approve the entry, open the invitation from that mailbox and finish registration, legal acceptance and `/onboarding`; confirm a second join with the same address does not create a duplicate. Repeat once on a phone and once using only the keyboard.

Request -> pending -> Gaffer's explicit Dashboard approval -> personal invitation -> Clerk registration/legal acceptance -> application beta consent (`sentrapedia-beta-v2`) -> workspace. Uninvited, expired, used, revoked or forwarded invitations must be rejected by Clerk. Dashboard revoke/deny handles unused invitations; do not mistake this for disabling an existing user. No automatic invitation endpoint or custom rejection email service exists.

Private metadata contains `sentrapediaBetaConsent` (`version: sentrapedia-beta-v2`, server `acceptedAt`), `sentrapediaBetaProfile` (profession from a fixed list, STR number as typed and not verified, practice location; since 2026-11-17 required, so an account without it returns to onboarding) and independent `sentrapediaBetaAccess.disabled`. Consent cannot clear suspension. Every workspace page/analysis/sync request fetches current backend identity and metadata; lookup/configuration failures deny, not anonymously admit. Since 2026-11-02 the acknowledgement is enforced again: a signed-in doctor without the current version is sent to `/onboarding` by the workspace page and answered `403 CONSENT_REQUIRED` by `POST /api/aadi` and `/api/sync`; a new consent version requires explicit renewed acknowledgement. The account page `/account` (Clerk's profile widget: email, passkeys, active devices, deletion) is reachable before the acknowledgement, so an account can be closed without agreeing to anything. No clinical content is sent to Clerk. Only the public publishable key is passed to the client provider; the provider sends no telemetry and renders its widgets in Indonesian (`@clerk/localizations` `idID`).

## Browser hardening, idle lock, passkeys and erasure (2026-11-02)

- `src/proxy.ts` sets a per-request Content-Security-Policy (nonce plus `strict-dynamic` for scripts, the Clerk Frontend API host from the publishable key as the only foreign connect target, `frame-ancestors 'none'`) and the static headers in `src/lib/auth/headers.ts` (HSTS, nosniff, Referrer-Policy, Permissions-Policy with the microphone kept for dictation) on every response it sees, denials included. Development adds `'unsafe-eval'` and websockets for Next's own tooling; production adds `upgrade-insecure-requests`.
- `SessionBoundary` signs the session out after 30 minutes without a pointer, key, wheel or touch event and says so on the locked page. Clerk's inactivity timeout in the dashboard is the server-side half of this and is a separate (tier 1) step.
- A doctor without a passkey sees a one-line bar offering to add one through Clerk's WebAuthn ceremony on that device; "Nanti saja" hides it in that browser. Enrolment needs passkeys enabled on the Clerk instance (dashboard, tier 1); until then the bar reports Clerk's refusal in one line.
- `POST /api/webhooks/clerk` verifies Clerk's Standard Webhooks signature with `CLERK_WEBHOOK_SIGNING_SECRET` and, on `user.deleted`, deletes the account's `profile` row in Neon (cascading to templates and synced documents) under the same row-level-security principal every query uses. Without the secret the route answers 503 and purges nothing; a failed purge answers 500 so Clerk retries. The proxy sends this path straight to the route, as it does the readiness probe.

## Configuration and build

Install/build/test commands stay capsule-local. Missing credentials must not break builds; runtime then displays unavailable and analysis POST returns 503. Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` and bare HTTPS `SENTRAPEDIA_PUBLIC_ORIGIN` securely at runtime. Production accepts matching live keys only. If a publishable key is embedded at image build time, supply `--build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=...` and use the same instance at runtime; no secret build ARG. Root layout is dynamic and supplies the runtime publishable key explicitly. A real secret never enters a plan, image ARG, repository or test log.

For a deliberate **development/test-only**, loopback-bound local session, set `SENTRAPEDIA_AUTH_MODE=local`, `NODE_ENV=development`, `SENTRAPEDIA_HOST=127.0.0.1`, and leave `SENTRAPEDIA_PUBLIC_ORIGIN` absent. This is not a demo authentication alternative and must never be used with a tunnel or public listener. Production always denies local mode. The managed launcher remains loopback by default. Keep the clinical engine, spend limits, identity-input checks and warm-up behavior unchanged. GET `/api/aadi` remains public readiness (no analysis); POST requires authorization before clinical work.

## Disable or enable a registered user

On Gaffer's explicit instruction, use the intended instance's server key in the operator process environment (or `node --env-file=<protected-file> scripts/beta-access.mjs ...`). Do not place the secret in command arguments. Identify the opaque Clerk user ID in the Dashboard:

```sh
npm run beta:access -- disable user_EXAMPLE
npm run beta:access -- enable user_EXAMPLE
```

Disable merges the backend-only flag first, snapshots active-session pages before revoking every listed session and leaves the flag disabled on partial failure. Repeat disable if revocation fails; never enable just to clear an error. Provider calls are bounded to 5 seconds each and the command has a 60-second work deadline; an exceptionally large session list (10,000) fails for manual investigation. New sessions still fail server authorization while disabled. Enable changes only the flag, grants neither consent nor a session, and requires the normal verified login flow. Messages omit emails, secrets, invitation URLs and provider response bodies. Concurrent remote metadata changes must be coordinated by the operator.

## Local data and session lifecycle

The workspace uses `sentrapedia-workspace-v2:<opaque-user-id>` and its scoped unreadable backup. Legacy `sentrapedia-workspace-v1` bytes are untouched and not assigned to the first login. Export an old workspace under the old protected build and explicitly import a reviewed JSON backup into the intended account; never copy all local storage. Restore/save/backup/clear act only on the current scope. Unreadable input is retained until explicit import or clear. Switching identities, sign-out and cached navigation unmount/lock workspace state and abort pending browser analysis work.

Namespacing is **not encryption**, and does not isolate data from the device owner or scripts on the same origin. Use individual browser profiles on shared devices, and enter no patient identity. Storage remains device-local, not Clerk data or cross-device sync.

## Release gates and rollback

No provisioning, email proof, DNS change, security-policy change, merge, push or deployment is implied by local tests. Keep the host-loopback mapping and firewall. Since 2026-12-09 the beta has no edge gate (no Cloudflare Tunnel or Access; Caddy on the server terminates TLS), so Clerk is the only door. Before requesting cutover, prove the actual native pending/invited/expired/revoked flow, required legal acceptance, OTP delivery, disabled/new-session denial, two-user isolation and mobile/keyboard use with a personally approved test account. Mocks are not delivery proof. Gaffer must separately authorize release and removal of the redundant end-user Access gate. Publish prepared marketing `/apply` and `/sign-in` links only with that cutover.

Rollback: never restore an application image built before Clerk. No edge gate exists to put in front of it, so it would be open to anyone; add and verify an edge gate first if such a rollback is ever needed. Preserve scoped and legacy browser data and keep the readiness probe and the identity-input and budget controls.
