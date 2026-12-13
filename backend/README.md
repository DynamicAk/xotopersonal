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

Audio and video requests use the `/sessions` lifecycle and require an approved professional whose matching call service is enabled and who is available. Companions and therapists share the professional session flow. Set `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE` as server-side deployment secrets; never expose the certificate to the browser. `AGORA_TOKEN_TTL_SECONDS` defaults to 3600. The `/rtc/sessions/{id}/token` route issues participant-scoped Agora tokens after the professional accepts; video sessions can publish both audio and video. Payment collection is not integrated; these calls do not charge users.

For browser clients, set `NEXT_PUBLIC_API_URL` to the backend origin and set `NEXT_PUBLIC_CHAT_SOCKET_URL` only if Socket.IO is hosted on a different origin. Use real Firebase accounts for deployed testing. Emulator accounts are for local testing only.

Set `XOTO_ENABLE_DEMO_CHAT=1` only on a loopback-only development server to mount the retired in-memory conversation fixtures. The real-account `/chat` routes remain Firestore-backed.

## Tests

With the isolated emulator configuration, run these commands from backend.

    uv run --locked --env-file .env python -m unittest discover -s tests
    uv run --locked python tests/day3_integration.py

The integration script uses disposable emulator fixtures. Older JWT and phone cases require retired server code and are reported as skips.
