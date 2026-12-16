# Xoto Backend — API Contracts

Version 2.0 (V7 design) — 2026-12-06. Developer-approved design; team/client reconciliation pending. Development/test only. This replaces the proposed v1.0 interface baseline; prior version remains in Git history. The proposed interface table is historical design; see the implemented contract below for current routes.

## Shared conventions
- Firebase ID token in Authorization: Bearer <token>; server validates identity, custom claims, current account status, resource ownership and business state. Roles: user, professional, admin. No client-provided UID, price, approval, payment state or timestamps are authoritative.
- JSON, UTC timestamps, INR integer paise, durations in seconds, commission in basis points. IDs follow schema.json V7. Fields named amount, budget_min, budget_max and pricing rates are integer paise.
- Errors: 400 invalid input, 401 missing/invalid token, 403 forbidden, 404 absent resource, 409 conflict, 422 validation, 429 rate limit, 503 dependency unavailable. List responses: items and next_cursor. Idempotency-Key for payment creation; client_message_id for message retries.
- Firebase Auth handles credentials; no passwords or payment card information in Xoto payloads or documents.

## Proposed interfaces (not implemented)

| Method and path | Access | Request / expected behavior |
|---|---|---|
| POST /auth/verify | Valid token | Verify token; return UID and trusted role |
| GET /users/me | Active authenticated user | Own profile |
| PATCH /users/me | Active authenticated user | Permitted profile fields; phone/email through verified Auth |
| POST /app-sessions | Active authenticated user | Start login/device session; return app_session_id |
| PATCH /app-sessions/{id} | Owner | Update last_seen or end own app session |
| POST /consents | Active user | consent_type, policy_version; server checks approved version |
| POST /consents/{id}/revoke | Consent owner | Revoke; record timestamp |
| POST /conversations | Active user | professional_id; return deterministic conversation_id |
| GET /conversations | Participant | Paginated authorized conversations |
| GET /conversations/{id}/messages | Participant | Paginated permitted history, subject to retention/entitlement |
| POST /conversations/{id}/messages | Participant | client_message_id, message_type, text or protected attachment metadata; transactional quota/dedup |
| PATCH /conversations/{id}/messages/{mid} | Sender | Edit text within approved window |
| POST /conversations/{id}/messages/{mid}/receipt | Recipient | delivered/read; monotonic transition |
| POST /conversations/{id}/messages/{mid}/delete | Participant | self/everyone; ownership and window checks |
| POST /sessions/{id}/communication-token | Eligible participant | Verified funding and access; short-lived provider token |
| POST /sessions/{id}/reconnect | Eligible participant | Within 60-second grace; provider-confirmed reconnect resumes billing |
| POST /sessions/{id}/payments | Client | Initial/extension funding; idempotency key; server computes amount |
| GET /sessions/{id}/payments | Client | Own payment list |
| GET /payments/{id} | Payer | Own payment record |
| POST /payments/{id}/verify | Payer | Provider proof; server verifies actual provider state |
| POST /webhooks/{provider} | Verified provider signature | Deduplicate event ID, validate amount/currency/order, durable atomic processing |
| POST /sessions/{id}/review | Eligible reviewer | rating 1–5, optional review_text; unique session/reviewer |
| POST /complaints | Active participant | category, description, against_user_id, optional owned session |
| GET /complaints | Reporter | Own complaints |
| GET /admin/professionals | Authorized admin | Restricted verification review |
| POST /admin/professionals/{uid}/review | Authorized admin | Verification and approval outcomes; evidence required |
| PATCH /admin/users/{uid}/status | Authorized admin | Account status; enforce existing sessions too |
| PATCH /admin/complaints/{id} | Authorized admin | Status, resolution, assignment |

## Integration contracts and state rules
- Canonical Firestore: users, professional_profiles, consent_records, app_sessions, conversations, service_sessions, payments, payment_events, ratings_reviews, complaints, admin_actions. Messages at conversations/{conversation_id}/messages. The /sessions API uses service_session_id as ID. Old /professionals API maps to professional_profiles. No automatic migration or deletion of earlier data.
- Presence in RTDB presence/{uid}/connections/{connection_id} and last_seen; client uses onDisconnect. Busy state is server-authoritative from Firestore reservation, not just online status. Keep RTDB and Firestore access restricted independently.
- GET /presence/{uid} returns the saved availability_status and effective status. Present requires an open RTDB connection to appear online. Away is a manual setting, and busy is determined by the server reservation. The chat directory returns the same effective status as presence_status, or unknown if the presence service is unavailable.
- Conversation uniqueness per pair, 50 free user messages per conversation; paid chat access after quota requires verified entitlement (definition pending). Sender retry is idempotent; professional replies excluded; deletion does not restore quota. Text 5,000 characters; image 5 MB; audio/PDF 10 MB; no video attachments initially. Edit/delete-for-everyone 15 minutes; delete-for-self anytime; protected Storage paths. No unrestricted admin access.
- Session lifecycle requested -> accepted -> active <-> paused -> completed; terminal rejected/cancelled/expired/failed as applicable. Instant requests expire after 120 seconds. The proposed reconnect window is 60 seconds. Release only matching reservations. Provider evidence controls actual connected time.
- Price snapshot locked at acceptance; separate audio/video per-minute or fixed rates, accepted bids. Billing uses integer paise and connected seconds. Stop access before secured funds are exhausted. Full refunds are queued for captured payments when a session expires or ends before connection, including late captures after the session is no longer eligible. Refund attempts are idempotent and retried; terminal provider failures require manual review. Post-connect unused-time refunds and settlements are not implemented. Verify provider authorization/capture, signature, order, amount and currency; atomically deduplicate and credit once. Keep production payments disabled until product/compliance approvals are complete.
- Profile verification data remains private; public listing projects allowlisted fields only. Store file paths, not public permanent URLs. Server validates access and uses restricted rules; Admin SDK bypasses rules. Existing rules remain deny-by-default until tested.
- Firebase Storage paths: professionals/{uid}/photo/{file_id}, verifications/{uid}/{file_id}, conversations/{conversation_id}/attachments/{message_id}/{file_id}. Storage remains pending Blaze activation. Separate dev and prod projects.

## Required team decisions before implementation of affected policies
Earlier client v1.0 requested admin-set pricing, no refunds except exceptions and no customer-facing history after a session. V7 choices differ; resolve with client/team before those policies are implemented or any live use. Also confirm commission, taxes, rounding, provider authorization/capture, settlements, paid chat entitlement and duration, audio/video call_time semantics, retention, deletion, clinical scope, adult eligibility, credential review, consent and crisis handling. Agree provider evidence, recovery and reservation expiry handling; keep clinical/support goal data restricted. Use dummy data and test-mode payments only.

## Acceptance checks
Test auth and account restriction; no privilege escalation; Firestore/RTDB/Storage participant isolation; atomic reservation; duplicate/retried messages and quota; payment dedup and wrong amount; disconnect/reconnect and exhaustion; refund failure and complaint permissions. Only mark endpoints operational after tests. Do not launch real consultations or payments until team and compliance approvals.

## Implemented Day 3 contract (merged backend)
- Protected routes require a Firebase bearer ID token from Google or email/password sign-in and a verified email. POST /users/me accepts no profile fields, provisions an ordinary user once per UID, and returns uid, role, account_status, and profile_setup_required. The setup flag is true only for ordinary accounts explicitly marked incomplete at provisioning. Existing accounts without a completion field can complete their profiles from Account. GET /auth/me continues to return the trusted identity.
- GET /users/me returns the signed-in user's display_name, email, phone, photo_file_id, google_photo_url, and profile_completed alongside their identity. PATCH /users/me accepts a trimmed display_name (1–40 characters), an optional E.164 contact phone (null clears it), and optional remove_google_photo. Only ordinary users can update their own record. Saving marks the profile complete; identity email and role are read-only. The existing client_profile storage upload attaches the S3 photo and clears any Google photo fallback.
- POST /professionals/apply accepts an active user application. GET /professionals/me returns the caller's profile and PATCH /professionals/me updates permitted public fields and availability for approved professionals. GET /professionals returns a paginated approved and verified projection for signed-in accounts.
- Approved, verified professionals can save their own INR per-minute or fixed-price rates through PATCH /professionals/me. At least one call mode needs to be enabled with a positive integer paise rate for the selected pricing model. Rate and mode changes are validated together.
- The therapy directory uses GET /professionals?therapists_only=true and GET /professionals/directory/{uid}. Both require a signed-in active account and include only approved, verified therapists with active professional accounts. Keep following next_cursor even if a filtered page is empty. The projection exposes a display name, qualifications, specialization, bio, optional languages and registration, and INR rates for enabled modes. Rates are integer paise with a per-minute or fixed-price model. A profile display_name takes precedence over the approved therapist's account display_name. Unlisted details remain optional. The directory has no live presence or advance booking contract.
- GET /professionals/admin/pending, PATCH /professionals/admin/{uid}/review, and POST /professionals/admin/{uid}/sync-role require an admin. Approval updates the Firestore role and Firebase custom claim. If claim synchronization fails, the admin can retry the sync route. Clients refresh their ID token when the API returns a role claim mismatch.
- GET /professionals/admin/applications lists up to 100 records with optional status filtering. Unfiltered requests also return total, pending, approved, and rejected counts across Firestore. GET /users lists up to 100 provisioned accounts with UID, display name, email, role, status, and creation time. Both routes require an admin.
- New applications retain the submitted applicant type, display name, languages, registration number, and companion details. PATCH /professionals/admin/{uid}/applicant-type requires admin access, a pending application, and explicit applicant consent. Approval uses the recorded type to set therapist classification. Registered professionals need a registration number and qualifications before approval. Older applications retain their existing classification.
- POST /sessions accepts professional_id, session_type, and duration_minutes for audio/video (1–180; chat is only available in isolated simulation). The server snapshots the accepted price and computes the total in integer paise. Per-minute rates are multiplied by duration; fixed-price services charge the configured price for the selected maximum duration. Requests require an online, available professional with that mode enabled.
- POST /sessions/{id}/payments creates or returns the session's single idempotent Cashfree initial order; the server computes amount from its locked price snapshot. It requires a Firebase-authenticated customer, Idempotency-Key, and checkout phone number. GET /sessions/{id}/payments exposes only the customer's payment status. POST /sessions/{id}/payments/{payment_id}/verify fetches actual Cashfree payment details; browser checkout results are not authoritative.
- POST /webhooks/cashfree verifies x-webhook-signature against the exact raw body and timestamp, fetches actual Cashfree payment data, validates order/payment IDs, amount, and INR currency, then atomically records event, payment, and session funding in Firestore. Duplicate provider events do not credit twice. Access is enabled only after verified payment; late success after an expired, cancelled, or otherwise ineligible session is marked refund_pending and automatically processed/retried by the payment flow and worker. Terminal refund failures are surfaced as manual-review state.
- GET /sessions and GET /sessions/{id} remain participant-scoped and include display-name snapshots and payment status. POST /sessions/{id}/accept, /reject, /cancel, /start, /end implement lifecycle checks; ending an accepted or active call is idempotent and releases its reservation. New requests expire in 120 seconds; request cooldown is 120 seconds; accepted reservation lease is five minutes. Presence remains server-authoritative from reservation plus RTDB connections.
- POST /rtc/sessions/{id}/token issues participant-scoped Agora credentials only after verified payment and caps the pre-join token to the accepted join deadline. Signed Agora RTC webhook events 107/108 track current participants; the authenticated POST /rtc/sessions/{id}/connected also starts the paid timer when the app observes the peer join, so a missing webhook cannot leave a connected call without a deadline. The server persists `started_at` and `call_ends_at` once; reconnects never extend the paid duration. Token expiry is capped at `call_ends_at`; run `python -m session_expiry_worker` from the backend directory as a durable process to complete due calls, release matching reservations, disconnect Agora participants, reconcile stale pending/failed Cashfree payments, and retry queued refunds. Agora REST kicking uses `AGORA_CUSTOMER_ID` and `AGORA_CUSTOMER_SECRET`; these are distinct from `AGORA_APP_CERTIFICATE` used for RTC tokens. Configure the token and webhook secrets in the API, and provide `AGORA_APP_ID` plus the REST Customer ID/Secret to the worker. Deploy the worker with Firestore indexes. Payment records, platform commission, professional earnings, and settlements remain separate; no commission or settlement is calculated here.
- Production CORS requires `XOTO_ENV=production` and explicit HTTPS `ALLOWED_ORIGINS`. General API/socket/webhook rate limiting remains pending selection of the AWS deployment and shared limiter. TLS termination, CloudWatch shipping/alarms, Agora webhook registration, and worker supervision are deployment responsibilities and must be completed before production.
- The /chat REST routes and Socket.IO events serve authenticated accounts and Firestore-backed chat requests/messages. GET /chat/professionals and GET /chat/professionals/{uid} expose only active, approved professionals. POST /chat/conversations creates or reuses a participant-scoped request; GET /chat/requests and POST /chat/conversations/{id}/respond are restricted to the assigned professional. Socket.IO requires a verified Firebase ID token; users can join only their own conversations, and senders are derived from that token. Messages are limited to 5,000 characters. Paid chat access, retention, and moderation remain unimplemented.
- New applications retain the submitted applicant type, display name, languages, and companion details. The API still accepts a registration number from older clients. PATCH /professionals/admin/{uid}/applicant-type requires admin access, a pending application, and explicit applicant consent. Approval uses the recorded type to set therapist classification. Registered professionals need qualifications and either an uploaded registration certificate or an existing registration number before approval. Older applications retain their existing classification.
- POST /sessions accepts only professional_id and session_type (audio/video; chat only in isolated simulation). Instant voice and video requests require an online, available professional with a rate for that mode. GET /sessions and GET /sessions/{id} are participant-scoped and include display-name snapshots when available. GET /sessions?requested_only=true lists pending requests for the signed-in participant. POST /sessions/{id}/accept, /reject, /cancel, /start, /end implement lifecycle checks. Start remains blocked outside isolated simulation pending verified funding/provider access.
- Acceptance atomically reserves the professional and snapshots call pricing (model, mode, amount_paise, currency). Chat simulation has null price snapshot. New requests expire in 120 seconds; per customer/professional/mode cooldown is 120 seconds even after early cancellation/rejection. Accepted lease 5 minutes; simulated active lease 15 minutes; lazy recovery. Presence is server-authoritative from reservation plus RTDB connections. Agora audio and video transport are supported for accepted call sessions; billing, paid chat access, and payment are not implemented.
- The /chat REST routes and Socket.IO events serve authenticated accounts and Firestore-backed chat requests/messages. GET /chat/professionals and GET /chat/professionals/{uid} expose only active, approved professionals. POST /chat/conversations creates or reuses a participant-scoped request; GET /chat/requests and POST /chat/conversations/{id}/respond are restricted to the assigned professional. Socket.IO requires a verified Firebase ID token; users can join only their own conversations, and senders are derived from that token. Messages are limited to 5,000 characters. Paid chat access, retention, moderation, and payment remain unimplemented.
- POST /chat/conversations/{id}/end accepts the current request's requested_at from either participant. It persists the ended state and emits chat_status to both participants. Ending the same request again is safe and a stale request cannot close a newer chat. Existing messages are preserved. Members can submit a new request, and sending is blocked until the professional accepts it. The respond endpoint also requires the current requested_at so a stale action cannot accept or decline a newer request.
- POST /rtc/sessions/{id}/token issues participant-scoped Agora audio or video credentials after an accepted call request. Video tokens allow audio and video publishing; the first token request marks the session active. Either participant can end an active call. Configure Agora credentials server-side. No payment is collected; this is not a production billing integration.
- The legacy in-memory /conversation demo routes remain disabled by default. Enable them only with XOTO_ENABLE_DEMO_CHAT=1 on a loopback-only development server using synthetic accounts.
- Local personal backend passed 4 unit tests and 34 emulator checks; combined organization application requires independent rerun.

## Authenticated S3 file storage

All storage endpoints require an active account and a Firebase ID token. They return
503 when storage is disabled or AWS configuration cannot be used. The browser
receives short-lived S3 permissions. Firestore and S3 keys are managed by FastAPI.

| Method and path | Request and result |
| --- | --- |
| GET /storage/status | Returns enabled, max_image_bytes, max_document_bytes, and the caller's current photo_file_id (nullable). |
| POST /storage/upload-url | Takes original_name, content_type, size_bytes, and purpose. Returns 201 with file_id, url, fields, and expires_in. POST the fields and then the file as multipart form data directly to the returned URL. |
| POST /storage/{file_id}/complete | Validates the staged object and returns file_id and status=uploaded. For photos, success also updates the profile reference. Calling again after completion returns the same result. |
| GET /storage/{file_id}/download-url | Returns url, expires_in, and original_name for validated, authorized files. Request a new URL after expiry. |
| DELETE /storage/{file_id} | Returns 204 for an owner-authorized deletion. Deleting a current photo clears its reference. Attached application documents are retained. Repeat after a transient storage failure. |

Purposes are client_profile, therapist_profile, companion_profile, verification,
certificate, and registration. The default limits are 5 MiB for photos and 10 MiB
for documents. Photos accept JPEG, PNG, and WebP. Documents accept PDF, JPEG, and PNG.
The backend also checks actual object length, MIME, and decodability. A 422 for
invalid content requires a new upload. Missing staged objects and invalid state
transitions return 409. Files outside the caller's access return 404.

The owner may download a validated file. Signed-in accounts may download the
current photo of an active, approved and verified directory professional.
Client photos are owner-only. Admins may download verified files referenced
from an application. Verification documents are served as attachments.

POST /professionals/apply accepts optional verification_file_ids. FastAPI
checks each reference for ownership, document purpose, and uploaded state in
the same Firestore transaction that creates the application. The admin
application endpoints return the reference IDs. Legacy
verification_document_paths remain supported for existing records.
