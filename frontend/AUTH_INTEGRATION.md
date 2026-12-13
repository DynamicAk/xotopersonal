# Local Firebase authentication

Use Node 24.12 or later within the Node 24 line for the checked-in Firebase SDK. Run npm ci in the frontend directory. Copy .env.example to the ignored .env.local. The frontend and backend must use the same Firebase project. Start the backend on port 8000 and the frontend with npm run dev -- --port 3123.

## Local emulators

Follow the backend README to start the demo-xoto-day3 emulators. Use these frontend values with the emulator. Open the frontend at http://127.0.0.1:3123.

    NEXT_PUBLIC_FIREBASE_API_KEY=fake-key
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-xoto-day3.firebaseapp.com
    NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-xoto-day3
    NEXT_PUBLIC_FIREBASE_APP_ID=1:123:web:local
    NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099
    NEXT_PUBLIC_API_URL=http://127.0.0.1:8000

The Auth emulator simulates Google accounts and prints verification and reset links locally.

## Instant requests

Set `NEXT_PUBLIC_FIREBASE_DATABASE_URL` to the Realtime Database URL for the same project as the backend. For `demo-xoto-day3`, use `https://demo-xoto-day3-default-rtdb.firebaseio.com`. When the Auth emulator is enabled, browser presence uses the Realtime Database emulator on port 9000 of the same host. Use the presence rules in `backend/database.presence.rules.json` through the isolated emulator configuration. A shared Firebase project needs approved presence rules before professional browsers can register their connections.

## Shared development project

Enable Google and Email/Password in Firebase Authentication, set the Google provider support email, and authorize the hostname used by the frontend. Use the development project's web app identifiers and matching backend credentials. Leave the emulator and demo switches off. Verify a real Google popup and delivery of verification and reset emails with development accounts.

For the local production preview with NEXT_PUBLIC_API_URL=http://localhost:8000, open http://localhost:3123. Firebase authorizes the hostname, so the preview redirects 127.0.0.1 to localhost before sign-in.

Verified accounts get an ordinary Firestore profile on first sign-in. The backend trusts its own role record and the matching Firebase custom claim. After approval, the frontend refreshes a stale ID token and rechecks account access when the browser regains focus. Therapist routing also requires an approved, verified therapist profile. Administrators use the protected backend review routes.

Existing phone accounts stay in Firebase. Plan account linking separately if an existing user should retain access under an enabled provider.

## Local communication demo

For synthetic fixture accounts, set NEXT_PUBLIC_XOTO_DEMO_AUTH=1 in development and XOTO_ENABLE_DEMO_CHAT=1 on the loopback backend. The fixture selector uses no SMS. Production frontend builds always use Firebase sign-in.
