# Xoto application security review

Reviewed on 29 December 2026 against [d2222e2](https://github.com/DynamicAk/xotopersonal/commit/d2222e26ec6a783637de350b3c4b3ebe62ca9ad4) · [Backend setup and release guidance](backend/README.md)

**Main finding:** The backend documentation lists API rate limiting as pending. Confirm that shared limits are in place before opening public access. Keep real payments disabled until sandbox checks and product and compliance approvals are complete.

## Results at a glance

| Result | Count | Meaning |
| --- | ---: | --- |
| 🟢 Observed | 8 | The reviewed code contains a relevant safeguard. Coverage may vary across features. |
| 🟡 Verify | 7 | More evidence is needed from code, tests or deployment settings. |
| 🔴 Pending | 1 | The project documents an outstanding control. |
| ⚪ N/A | 3 | The reviewed features do not use the mechanism in question. |

## All 19 checks

| # | Check | Result | Evidence and follow-up |
| ---: | --- | --- | --- |
| 1 | Cross-site scripting (XSS) | 🟡 Verify | [ConversationRoom](frontend/src/components/companions/ConversationRoom.tsx) renders messages as React text. Confirm safe rendering across other user-controlled fields. |
| 2 | Record ownership (IDOR) | 🟢 Observed | [Chat](backend/routes/chat.py) checks conversation membership. [Payments](backend/routes/payments.py) checks payer ownership. |
| 3 | Admin access | 🟢 Observed | [Professional review routes](backend/routes/professionals.py) require the admin role on the server. |
| 4 | API key exposure | 🟡 Verify | The [backend setup](backend/README.md) keeps provider secrets server-side. Check deployed settings and browser builds for private credentials. Firebase client identifiers are expected in the browser. |
| 5 | Prompt injection | ⚪ N/A | No AI instruction-processing feature was identified in scope. Revisit if Xoto adds an AI assistant. |
| 6 | Privilege escalation at signup | 🟢 Observed | [Account provisioning](backend/routes/auth.py) assigns the user role and checks Firebase claims against stored roles. |
| 7 | Price tampering | 🟢 Observed | [Session pricing](backend/routes/sessions.py) uses server-side rates and a stored price snapshot. |
| 8 | Payment authenticity | 🟢 Observed | [Cashfree handling](backend/routes/payments.py) verifies webhook signatures, provider status, amount and currency. Complete sandbox integration checks before launch. |
| 9 | Coupon replay | ⚪ N/A | No coupon redemption flow was identified in scope. Revisit if discounts are added. |
| 10 | Negative quantities | 🟢 Observed | The relevant quantity is [session duration](backend/routes/sessions.py). Supplied values must be integers from 1 to 180 minutes. |
| 11 | OTP and login abuse | 🟡 Verify | [Firebase sign-in](frontend/src/services/auth.ts) uses Google and email/password in the reviewed flow. Confirm enabled providers, retry limits and any OTP settings in production. |
| 12 | SQL injection | ⚪ N/A | The reviewed backend uses Firestore. This finding covers SQL only. |
| 13 | Secrets in Git | 🟡 Verify | [Backend](backend/.gitignore) and [frontend](frontend/.gitignore) ignore local environment files. Historical exposure and secret-scanning coverage remain unverified. |
| 14 | File uploads | 🟡 Verify | [S3 processing](backend/services/s3_storage.py) checks size, type and file contents. Confirm malware screening and handling of rejected uploads. |
| 15 | Authentication and sessions | 🟢 Observed | [Authentication](backend/routes/auth.py) checks Firebase token revocation, account status and role consistency. |
| 16 | API rate limiting | 🔴 Pending | The [deployment notes](backend/README.md#L50) leave shared rate limiting open. Confirm any gateway coverage and verify enforcement across instances. |
| 17 | Database permissions | 🟢 Observed | [Firestore rules](backend/firestore.rules) deny direct client reads and writes. [Presence rules](backend/database.presence.rules.json) restrict access by identity and role. Confirm deployed rules and service-account permissions. |
| 18 | Dependency security | 🟡 Verify | The backend has a [lockfile](backend/uv.lock). Confirm automated dependency checks for both applications and review current alerts. |
| 19 | Security logging and monitoring | 🟡 Verify | [HTTP middleware](backend/main.py) logs request IDs, status, duration and exceptions. Confirm log redaction, retention and delivery of alerts to a responsible person. |

## Test results

The review ran two existing unit test suites locally. **All 13 tests passed.**

| Suite | Passed | Coverage |
| --- | ---: | --- |
| [Cashfree utilities](backend/tests/test_cashfree_utils.py) | 8/8 | Webhook signatures, amounts, identifiers, payment attempts and expiry |
| [Session lifecycle](backend/tests/test_session_lifecycle.py) | 5/5 | Session state transitions, timing and reservation rules |

To repeat these tests from the repository root with the backend environment configured, run:

```sh
cd backend
uv run --locked python -m unittest discover -s tests -p 'test_cashfree_utils.py'
uv run --locked python -m unittest discover -s tests -p 'test_session_lifecycle.py'
```

## Before production

- [ ] Document where shared rate limits are enforced and record the verification result.
- [ ] Resolve the seven **Verify** entries and confirm deployed Firebase rules and permissions.
- [ ] Exercise duplicate payment events, failed payments, late captures and refund retries in the Cashfree sandbox.
- [ ] Record product and compliance approvals before enabling real payments.

This review covered selected repository files and the two suites above. It did not include live traffic, cloud configuration, a full dependency or Git history scan, penetration testing or end-to-end payment tests. The results describe the linked revision and do not certify production security.
