# Xoto backend

FastAPI verifies Firebase identity, provisions Firestore users, and handles professional applications, presence, chat, voice sessions, and Agora credentials. See [API_CONTRACTS.md](API_CONTRACTS.md) for the implemented routes.

## Run locally

From the backend directory, install the locked dependencies.

    uv sync --locked --python 3.12

In a separate terminal, start the local emulators.

    firebase emulators:start --config firebase.day3-test.json --project demo-xoto-day3 --only auth,firestore,database

Create an ignored .env using .env.example. For local emulators, use these values.

    FIREBASE_PROJECT_ID=demo-xoto-day3
    FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
    FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
    FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000
    FIREBASE_DATABASE_URL=https://demo-xoto-day3-default-rtdb.firebaseio.com

Start the API and check /health.

    uv run --locked uvicorn main:app --host 127.0.0.1 --port 8000 --env-file .env

For a shared development Firebase project, use Application Default Credentials for that project and leave all emulator host variables unset. Keep credentials outside the repository.

## Tests

With the isolated emulator configuration, run these commands from backend.

    uv run --locked --env-file .env python -m unittest discover -s tests
    uv run --locked python tests/day3_integration.py

The integration script uses disposable fixtures. Older JWT and phone cases require retired server code and are reported as skips. Current communication tests still run against the preserved handlers.

## Real-account chat and voice

Chat requests and messages use authenticated Firebase accounts and Firestore; Socket.IO connections are also authenticated with a Firebase ID token. Only active accounts and approved, verified professionals are listed. Do not enable the retired in-memory fixture chat.

Audio and video requests use the `/sessions` lifecycle and require an approved professional whose matching call service is enabled and who is available. Companions and therapists share the professional session flow. Members select a duration from 1 to 180 minutes; the backend calculates the total from the locked per-minute or fixed-price snapshot. Cashfree starts in sandbox mode by default. Configure `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`, `CASHFREE_ENV=sandbox`, `CASHFREE_API_VERSION`, and `FRONTEND_URL` in the ignored backend `.env`; keep the secret server-side. Register `https://<api-host>/webhooks/cashfree` in Cashfree and subscribe to payment status events. The webhook verifies the raw-body signature and fetches the actual payment status before funding a session. Never grant access based on the browser callback.

Set `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`, `AGORA_WEBHOOK_SECRET`, `AGORA_CUSTOMER_ID`, and `AGORA_CUSTOMER_SECRET` as server-side deployment secrets; never expose them to the browser. The App Certificate signs RTC tokens; the RESTful API Customer ID and Customer Secret (from Agora Console's RESTful API credentials) authenticate calls to Agora's kicking-rule API and are not interchangeable. The API needs all five values; the expiry worker needs only `AGORA_APP_ID`, `AGORA_CUSTOMER_ID`, and `AGORA_CUSTOMER_SECRET`. In Agora Console, register `https://<api-host>/rtc/webhooks/agora` and subscribe to RTC communication-profile events `107` (user joined) and `108` (user left). Signature verification uses the exact raw body and Agora's `Agora-Signature` (HMAC-SHA1) or `Agora-Signature-V2` (HMAC-SHA256). Signed callbacks start the call clock when both participants are in the channel; the authenticated `POST /rtc/sessions/{id}/connected` endpoint is a fallback called when the app observes the peer join. The paid deadline is persisted once and cannot be extended by reconnects. Agora tokens expire no later than the paid duration.

Run `python -m session_expiry_worker` from the backend directory as a separate, continuously running backend worker. It expires accepted sessions whose join window elapsed, marks due calls completed, releases matching professional reservations, reconciles stale pending/failed Cashfree payments, and retries queued refunds. Payments captured after a session is no longer eligible are automatically queued for a full refund; provider failures are retried, and terminal failures are marked for manual review and logged. Its logs include startup/heartbeat messages and each paid call it completes, including its session ID, paid duration, deadline, and whether Agora accepted the disconnect request. The worker requires the Firestore indexes in `firestore.indexes.json`; configure the chosen AWS service to restart it and ship/alert on its logs. Deploy HTTPS at the AWS ingress/load balancer; the application cannot enforce the TLS termination settings until the AWS hosting design is selected.

Set `XOTO_ENV=production`, `ALLOWED_ORIGINS=https://xoto.live`, and `FRONTEND_URL=https://xoto.live` in production. Keep `http://localhost:3000` only in local development configuration. The app refuses production startup with missing origins or non-HTTPS origins. Set `XOTO_ENV=development` for local work.

Rate limiting is intentionally left as a deployment TODO until the AWS target and shared limiter are selected. Refunds are automated only for payments captured after a session is cancelled, expires, or otherwise becomes ineligible before connection; post-connect unused-time refunds are not implemented. Commission, companion earnings, settlements, and paid chat are not implemented. Test duplicate webhooks, failed and dropped payments, late payment events, refund retries, call join/leave ordering, worker restarts, and duration boundaries in sandbox before production activation. Real payments should remain disabled until product/compliance approvals are complete.

For browser clients, set `NEXT_PUBLIC_API_URL` to the backend origin and set `NEXT_PUBLIC_CHAT_SOCKET_URL` only if Socket.IO is hosted on a different origin. Use real Firebase accounts for deployed testing. Emulator accounts are for local testing only.

Set `XOTO_ENABLE_DEMO_CHAT=1` only on a loopback-only development server to mount the retired in-memory conversation fixtures. The real-account `/chat` routes remain Firestore-backed.

## Tests

With the isolated emulator configuration, run these commands from backend.

    uv run --locked --env-file .env python -m unittest discover -s tests
    uv run --locked python tests/day3_integration.py

The integration script uses disposable emulator fixtures. Older JWT and phone cases require retired server code and are reported as skips.
