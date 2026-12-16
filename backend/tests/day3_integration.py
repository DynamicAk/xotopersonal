"""Day 3 API integration checks: local Firebase emulators only, disposable fixtures.

Run from backend with python tests/day3_integration.py. No cloud credentials needed.
"""
import asyncio
import os
import sys
import json
import secrets
import threading
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from unittest.mock import AsyncMock, patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError

PROJECT = "demo-xoto-day3"
RTDB_NAMESPACE = PROJECT + "-default-rtdb"
# Override environment before importing Firebase; never connect to cloud.
os.environ.update(FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099",
                  FIRESTORE_EMULATOR_HOST="127.0.0.1:8080",
                  FIREBASE_DATABASE_EMULATOR_HOST="127.0.0.1:9000",
                  FIREBASE_PROJECT_ID=PROJECT, GCLOUD_PROJECT=PROJECT,
                  GOOGLE_CLOUD_PROJECT=PROJECT,
                  FIREBASE_DATABASE_URL=f"http://127.0.0.1:9000?ns={RTDB_NAMESPACE}",
                  XOTO_DAY3_SIMULATION="1", XOTO_DAY3_TEST_PROJECT=PROJECT)
os.environ.pop("GOOGLE_APPLICATION_CREDENTIALS", None)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import firebase_admin
from firebase_admin import auth, db as rtdb, credentials
from google.auth.credentials import AnonymousCredentials
from google.cloud.firestore_v1.base_query import FieldFilter

class EmulatorCredential(credentials.Base):
    def get_credential(self):
        return AnonymousCredentials()

firebase_app = firebase_admin.initialize_app(EmulatorCredential(), {
    "projectId": PROJECT, "databaseURL": os.environ["FIREBASE_DATABASE_URL"]
})
from firebase import db
from main import app, fastapi_app, sio
from fastapi.testclient import TestClient
from botocore.response import StreamingBody
from pypdf import PdfWriter
from routes.storage import get_storage
from services.s3_storage import S3Storage
from config import StorageSettings

assert db.project == PROJECT
fastapi_app.state.day3_simulation = True
prefix = "day3_" + secrets.token_hex(6)
password = secrets.token_urlsafe(24)
uids = []
tokens = {}
file_ids = []
conversation_ids = []
passed = 0

def check(label, condition):
    global passed
    if not condition:
        raise AssertionError(label)
    passed += 1
    print("PASS:", label, flush=True)

def http_json(url, method="GET", body=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = Request(url, data=None if body is None else json.dumps(body).encode(),
                  headers=headers, method=method)
    try:
        with urlopen(req, timeout=15) as res:
            return res.status, json.load(res)
    except HTTPError as exc:
        return exc.code, json.loads(exc.read())

def login(email):
    code, payload = http_json(
        "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-key",
        "POST", {"email": email, "password": password, "returnSecureToken": True})
    if code != 200:
        raise RuntimeError("Auth emulator sign-in failed")
    return payload["idToken"]

def fixture(name, role, *, verified=True, provision=True):
    uid = prefix + "_" + name
    email = uid + "@example.test"
    auth.create_user(uid=uid, email=email, password=password, email_verified=verified, app=firebase_app)
    uids.append(uid)
    auth.set_custom_user_claims(uid, {"role": role}, app=firebase_app)
    if provision:
        db.collection("users").document(uid).set({"user_id": uid, "role": role,
                                                 "account_status": "active", "display_name": name})
    tokens[name] = login(email)
    if role == "professional":
        db.collection("professional_profiles").document(uid).set({
            "professional_id": uid, "user_id": uid, "approval_status": "approved",
            "verification_status": "verified", "availability_status": "available",
            "reservation": None, "audio_call_enabled": True, "video_call_enabled": True,
            "pricing_model": "per_minute", "audio_price_per_minute": 100,
            "video_price_per_minute": 100, "currency": "INR"})
        rtdb.reference(f"presence/{uid}/connections/test", app=firebase_app).set({"connected_at": {".sv": "timestamp"}})
    return uid

def call(name, method, path, body=None):
    headers = {"Authorization": "Bearer " + tokens[name]} if name else {}
    with TestClient(app, raise_server_exceptions=True) as client:
        response = client.request(method, path, headers=headers, json=body)
        if response.status_code >= 400:
            print(f"HTTP {response.status_code}: {name} {method} {path}: {response.text[:500]}", flush=True)
        return response

def race(jobs):
    barrier = threading.Barrier(len(jobs))
    def work(job):
        barrier.wait(timeout=10)
        return call(*job)
    with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
        return list(pool.map(work, jobs))

def check_auth():
    code, anonymous = http_json(
        "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key",
        "POST", {"returnSecureToken": True})
    if code != 200:
        raise RuntimeError("Auth emulator anonymous fixture failed")
    tokens["anonymous"] = anonymous["idToken"]
    uids.append(anonymous["localId"])
    unsupported = call("anonymous", "POST", "/users/me")
    check("unsupported sign-in providers are refused", unsupported.status_code == 403
          and unsupported.json()["detail"] == "Sign in with Google or email and password")
    check("legacy communication routes are absent from the normal app", call(None, "GET", "/chat/users").status_code == 404)
    uid = fixture("applicant", "user", provision=False)
    user_ref = db.collection("users").document(uid)
    unverified = fixture("unverified", "user", verified=False, provision=False)
    fixture("unprovisioned_admin", "admin", provision=False)
    check("email verification is required before provisioning", call("unverified", "POST", "/users/me").status_code == 403
          and not db.collection("users").document(unverified).get().exists)
    check("email verification is required on protected routes", call("unverified", "GET", "/auth/me").status_code == 403)
    check("privileged claims cannot self-provision", call("unprovisioned_admin", "POST", "/users/me").status_code == 403)
    check("client role fields are rejected", call("applicant", "POST", "/users/me", {"role": "admin"}).status_code == 422
          and not user_ref.get().exists)
    replies = race([("applicant", "POST", "/users/me")] * 2)
    expected = {"uid": uid, "role": "user", "account_status": "active"}
    initial = {**expected, "profile_setup_required": True}
    check("concurrent account initialization creates one ordinary profile",
          all(response.status_code == 200 and response.json() == initial for response in replies))
    created_at = user_ref.get().get("created_at")
    check("repeated initialization keeps the original profile",
          call("applicant", "POST", "/users/me").json() == initial and user_ref.get().get("created_at") == created_at)
    check("customer receives trusted identity", call("applicant", "GET", "/auth/me").json() == expected)
    check("member profile rejects blank names and identity fields",
          call("applicant", "PATCH", "/users/me", {"display_name": "  "}).status_code == 422
          and call("applicant", "PATCH", "/users/me", {"display_name": "Test", "role": "admin"}).status_code == 422)
    saved = call("applicant", "PATCH", "/users/me", {"display_name": "  Test Member  ", "phone": "+919876543210"})
    check("member profile persists without repeating setup",
          saved.status_code == 200 and saved.json()["display_name"] == "Test Member"
          and saved.json()["profile_completed"] is True
          and call("applicant", "GET", "/users/me").json() == saved.json()
          and call("applicant", "POST", "/users/me").json() == {**expected, "profile_setup_required": False})
    admin_account = call("admin", "GET", "/auth/me").json()
    check("admin account shows its trusted UID, role, and status",
          bool(admin_account["uid"]) and admin_account["role"] == "admin" and admin_account["account_status"] == "active"
          and call("admin", "GET", "/auth/admin-check").status_code == 200)
    check("customer and professional cannot list pending applications",
          all(call(actor, "GET", "/professionals/admin/pending").status_code == 403 for actor in ("applicant", "pro")))
    for admin_route in ("/professionals/admin/applications", "/users"):
        check(f"{admin_route} requires an admin",
              call(None, "GET", admin_route).status_code == 401
              and all(call(actor, "GET", admin_route).status_code == 403 for actor in ("applicant", "pro")))
    users = call("admin", "GET", "/users").json()["items"]
    account = next(item for item in users if item["uid"] == uid)
    check("admin users list projects the provisioned account fields",
          account["email"] == f"{uid}@example.test" and account["role"] == "user"
          and account["account_status"] == "active" and account["created_at"] and "phone" not in account)
    application = {"title": "Test clinician", "specialization": ["Listening"], "bio": "",
                   "qualifications": ["Test qualification"], "applicant_type": "therapist",
                   "display_name": "Test applicant", "languages": ["English"], "registration_number": None}
    check_storage_application(application)
    check("admin can see the pending applicant",
          any(item["professional_id"] == uid for item in call("admin", "GET", "/professionals/admin/pending").json()["items"]))
    pending = call("admin", "GET", "/professionals/admin/applications?status=pending").json()["items"]
    listed = next(item for item in pending if item["professional_id"] == uid)
    check("pending filter returns the saved application details",
          all(item["approval_status"] == "pending" for item in pending)
          and all(listed[field] == application[field] for field in ("display_name", "languages", "registration_number", "applicant_type")))
    before = call("admin", "GET", "/professionals/admin/applications?limit=1").json()
    check("dashboard counts cover applications beyond the first page",
          len(before["items"]) == 1 and before["counts"]["total"] > 1 and before["counts"]["pending"] >= 1)
    type_route = f"/professionals/admin/{uid}/applicant-type"
    type_change = {"applicant_type": "companion", "consent": True}
    check("changing applicant type requires an admin and explicit consent",
          call("applicant", "PATCH", type_route, type_change).status_code == 403
          and call("admin", "PATCH", type_route, {**type_change, "consent": False}).status_code == 422)
    check("admin can change a pending applicant's type",
          call("admin", "PATCH", type_route, type_change).json()["applicant_type"] == "companion"
          and call("admin", "PATCH", type_route, {**type_change, "applicant_type": "therapist"}).status_code == 200)
    review = {"decision": "approve", "reason": "Verified test applicant"}
    route = f"/professionals/admin/{uid}/review"
    check("customer cannot approve their own application", call("applicant", "PATCH", route, review).status_code == 403)
    check("admin can approve an application with a registration certificate and no number",
          call("admin", "PATCH", route, review).status_code == 200)
    after = call("admin", "GET", "/professionals/admin/applications?limit=1").json()["counts"]
    check("approval moves the dashboard count from pending to approved",
          after == {**before["counts"], "pending": before["counts"]["pending"] - 1,
                    "approved": before["counts"]["approved"] + 1})
    approved = call("admin", "GET", "/professionals/admin/applications?status=approved").json()["items"]
    check("approved filter shows the review reason and blocks later type edits",
          any(item["professional_id"] == uid and item["review_reason"] == review["reason"] for item in approved)
          and call("admin", "PATCH", type_route, type_change).status_code == 409)
    check("approval lists the registered professional in the therapy directory",
          call("admin", "GET", f"/professionals/directory/{uid}").json()["display_name"] == application["display_name"])
    rejected_uid = fixture("rejected_applicant", "user")
    companion_details = {"mood": "calm", "prompts": [{"question": "A favourite topic?", "answer": "Books"}]}
    companion = {"title": "Test companion", "specialization": ["Listening"], "bio": "", "qualifications": [],
                 "applicant_type": "companion", "additional_data": companion_details}
    check("companion application can be reviewed and rejected",
          call("rejected_applicant", "POST", "/professionals/apply", companion).status_code == 201
          and call("admin", "PATCH", f"/professionals/admin/{rejected_uid}/review", {"decision": "reject", "reason": "Test rejection"}).status_code == 200)
    rejected = call("admin", "GET", "/professionals/admin/applications?status=rejected").json()["items"]
    check("rejected filter preserves companion details and dashboard counts the rejection",
          any(item["professional_id"] == rejected_uid and item["additional_data"] == companion_details for item in rejected)
          and call("admin", "GET", "/professionals/admin/applications?limit=1").json()["counts"]["rejected"] == after["rejected"] + 1)
    check("old claim is rejected after approval", call("applicant", "GET", "/auth/me").status_code == 403)
    tokens["applicant"] = login(f"{uid}@example.test")
    check("refreshed token grants the professional role", call("applicant", "GET", "/auth/me").json()["role"] == "professional")
    check("approved professional can update their profile",
          call("applicant", "PATCH", "/professionals/me", {"bio": "Updated test bio"}).status_code == 200)
    check("professional cannot repeat the customer application flow",
          call("applicant", "POST", "/professionals/apply", application).status_code == 403)
    check("admin can resynchronize an approved role",
          call("admin", "POST", f"/professionals/admin/{uid}/sync-role").status_code == 200)
    user_ref.update({"account_status": "suspended"})
    check("inactive accounts lose access", call("applicant", "GET", "/auth/me").status_code == 403)


def check_directory(therapist, companion):
    path = "/professionals/directory/" + therapist
    check("directory requires sign in", call(None, "GET", path).status_code == 401)
    db.collection("professional_profiles").document(therapist).update({
        "is_therapist": True, "display_name": "Public therapist", "languages": ["English"],
        "registration_number": "TEST-123", "verification_document_paths": ["private"],
        "additional_data": {"private": True},
    })
    response = call("a", "GET", path)
    check("directory details expose the same approved therapist and public rate",
          response.status_code == 200 and response.json()["professional_id"] == therapist
          and response.json()["display_name"] == "Public therapist"
          and response.json()["rates"]["audio"] == {"amount_paise": 100, "model": "per_minute"}
          and response.json()["registration_number"] == "TEST-123" and response.json()["languages"] == ["English"])
    check("directory details omit private data",
          not {"verification_document_paths", "additional_data", "email", "reservation"} & response.json().keys())
    check("approved companion is excluded from therapist details",
          call("a", "GET", "/professionals/directory/" + companion).status_code == 404)
    cursor = prefix + "_"
    items = []
    for _ in range(30):
        response = call("a", "GET", f"/professionals?therapists_only=true&limit=1&cursor={cursor}")
        assert response.status_code == 200
        page = response.json()
        items.extend(page["items"])
        cursor = page["next_cursor"]
        if not cursor or cursor > prefix + "_zz":
            break
    check("filtered pagination reaches the same therapist details through empty pages",
          [item for item in items if item["professional_id"].startswith(prefix)] == [call("a", "GET", path).json()])
    db.collection("professional_profiles").document(therapist).update({"verification_status": "pending"})
    check("directory hides unverified therapists", call("a", "GET", path).status_code == 404)
    db.collection("professional_profiles").document(therapist).update({"verification_status": "verified"})


def check_end_chat(member_uid, professional_uid):
    body = {"professional_id": professional_uid}
    first = call("a", "POST", "/chat/conversations", body).json()["conversation"]
    conversation_id = first["id"]
    conversation_ids.append(conversation_id)
    path = f"/chat/conversations/{conversation_id}"
    version = {"requested_at": first["requested_at"]}
    accept = {"accept": True, **version}
    send_handler = sio.handlers["/"]["send_message"]

    def send(uid, message_id):
        with patch.object(sio, "get_session", AsyncMock(return_value={"uid": uid})), patch.object(sio, "emit", AsyncMock()):
            return asyncio.run(send_handler("test-socket", {
                "conversation_id": conversation_id, "message_id": message_id, "message": "Test message",
            }))

    check("only the assigned professional can accept the chat",
          call("otherpro", "POST", path + "/respond", accept).status_code == 404
          and call("pro", "POST", path + "/respond", accept).status_code == 200)
    check("members can message in an accepted chat",
          send(member_uid, "before-end").get("status") == "Message sent successfully")
    check("an outsider cannot end the chat", call("outsider", "POST", path + "/end", version).status_code == 404)
    with patch("routes.chat.emit_to_user", new_callable=AsyncMock) as emitted:
        response = call("a", "POST", path + "/end", version)
        check("member can end the chat and both participants are notified",
              response.status_code == 200 and response.json()["conversation"]["request_status"] == "ended"
              and {entry.args[0] for entry in emitted.await_args_list} == {member_uid, professional_uid}
              and all(entry.args[2]["request_status"] == "ended" for entry in emitted.await_args_list))
    check("ending a chat can be retried and the ended state persists",
          call("a", "POST", path + "/end", version).status_code == 200
          and call("pro", "GET", path).json()["conversation"]["request_status"] == "ended"
          and all(not call(role, "GET", "/chat/conversations").json()["items"] for role in ("a", "pro")))
    check("both participants are blocked from sending after End chat",
          send(member_uid, "ended-member").get("request_status") == "ended"
          and send(professional_uid, "ended-pro").get("request_status") == "ended")
    new = call("a", "POST", "/chat/conversations", body).json()["conversation"]
    check("a new chat request requires professional acceptance",
          new["id"] == conversation_id and new["request_status"] == "requested"
          and new["requested_at"] != first["requested_at"]
          and "error" in send(member_uid, "pending-member")
          and "error" in send(professional_uid, "pending-pro"))
    check("professional can accept the fresh request and an old End chat action cannot close it",
          call("pro", "POST", path + "/respond", accept).status_code == 409
          and call("pro", "POST", path + "/respond", {**accept, "requested_at": new["requested_at"]}).status_code == 200
          and call("a", "POST", path + "/end", version).status_code == 409
          and send(professional_uid, "after-reaccept").get("status") == "Message sent successfully")
    check("professional can also end the chat without deleting history",
          call("pro", "POST", path + "/end", {"requested_at": new["requested_at"]}).status_code == 200
          and call("a", "GET", path).json()["conversation"]["request_status"] == "ended"
          and "error" in send(member_uid, "after-pro-end")
          and len(list(db.collection("conversations").document(conversation_id).collection("messages").stream())) == 2)


def run():
    a = fixture("a", "user")
    b = fixture("b", "user")
    outsider = fixture("outsider", "user")
    p = fixture("pro", "professional")
    other = fixture("otherpro", "professional")
    fixture("admin", "admin")
    check_auth()
    check_directory(p, other)
    check_end_chat(a, p)
    body = {"professional_id": p, "session_type": "audio"}
    check("unauthenticated request denied", call(None, "POST", "/sessions", body).status_code == 401)
    check("professional cannot create customer request", call("pro", "POST", "/sessions", body).status_code == 403)
    check("client cannot supply authoritative fields", call("a", "POST", "/sessions", {**body, "status": "accepted"}).status_code == 422)
    presence = call("a", "GET", "/presence/" + p)
    check("professional fixture online", presence.status_code == 200 and presence.json().get("status") == "online")
    def member_presence():
        items = call("a", "GET", "/chat/professionals").json()["items"]
        return next(item["presence_status"] for item in items if item["id"] == p)

    check("member directory shows an available professional with a live connection", member_presence() == "online")
    check("manual Away takes effect while a professional tab is connected",
          call("pro", "PATCH", "/professionals/me", {"availability_status": "away"}).status_code == 200
          and member_presence() == "away")
    check("manual Present restores member-visible availability",
          call("pro", "PATCH", "/professionals/me", {"availability_status": "available"}).status_code == 200
          and member_presence() == "online")
    connections = rtdb.reference(f"presence/{p}/connections", app=firebase_app)
    connections.child("second-tab").set({"connected_at": {".sv": "timestamp"}})
    connections.child("test").delete()
    check("one remaining tab keeps the professional online", member_presence() == "online")
    connections.child("second-tab").delete()
    check("losing the last tab shows offline even when Present is selected",
          member_presence() == "offline"
          and call("pro", "GET", "/presence/" + p).json()["availability_status"] == "available")
    connections.child("test").set({"connected_at": {".sv": "timestamp"}})
    check("reconnecting a tab restores availability", member_presence() == "online")
    rs = race([("a", "POST", "/sessions", body)] * 2)
    print("Duplicate race responses:", [(x.status_code, x.text[:500]) for x in rs], flush=True)
    check("concurrent identical requests: exactly one 201 and one 409", sorted(x.status_code for x in rs) == [201, 409])
    sid_a = next(x.json()["service_session_id"] for x in rs if x.status_code == 201)
    rb = call("b", "POST", "/sessions", {"professional_id": p, "session_type": "chat"})
    check("different customer and mode can request", rb.status_code == 201)
    sid_b = rb.json()["service_session_id"]
    path = "/sessions/" + sid_a
    check("participant read allowed", call("a", "GET", path).status_code == 200 and call("pro", "GET", path).status_code == 200)
    check("outsider read denied", call("outsider", "GET", path).status_code == 404)
    check("outsider cancel denied", call("outsider", "POST", path + "/cancel").status_code == 404)
    check("admin not implicitly a participant", call("admin", "GET", path).status_code == 404)
    check("unassigned professional accept denied", call("otherpro", "POST", path + "/accept").status_code == 404)
    check("customer accept denied", call("a", "POST", path + "/accept").status_code == 403)
    check("start before acceptance denied", call("a", "POST", path + "/start").status_code == 409)
    check("outsider list does not expose sessions", call("outsider", "GET", "/sessions").json()["items"] == [])
    rs = race([("pro", "POST", "/sessions/" + sid + "/accept") for sid in (sid_a, sid_b)])
    check("concurrent acceptance: exactly one 200 and one 409", sorted(x.status_code for x in rs) == [200, 409])
    winner = next(i for i,x in enumerate(rs) if x.status_code == 200)
    sid, loser = (sid_a, sid_b) if winner == 0 else (sid_b, sid_a)
    owner, losing_owner = ("a", "b") if winner == 0 else ("b", "a")
    prof = db.collection("professional_profiles").document(p)
    check("reservation points to winner", prof.get().to_dict()["reservation"]["service_session_id"] == sid)
    check("losing request remains requested", db.collection("service_sessions").document(loser).get().to_dict()["status"] == "requested")
    check("busy presence", call(owner, "GET", "/presence/" + p).json()["status"] == "busy")
    check("loser cancellation cannot release winner reservation", call(losing_owner, "POST", "/sessions/" + loser + "/cancel").status_code == 200 and prof.get().to_dict()["reservation"]["service_session_id"] == sid)
    fastapi_app.state.day3_simulation = False
    try:
        check("normal backend blocks unfunded start", call(owner, "POST", "/sessions/" + sid + "/start").status_code == 409)
    finally:
        fastapi_app.state.day3_simulation = True
    check("authorized simulation starts", call(owner, "POST", "/sessions/" + sid + "/start").status_code == 200)
    check("outsider end denied", call("outsider", "POST", "/sessions/" + sid + "/end").status_code == 404)
    check("participant ends simulation", call("pro", "POST", "/sessions/" + sid + "/end").status_code == 200)
    check("reservation released", prof.get().to_dict()["reservation"] is None)
    check("presence restored", call(owner, "GET", "/presence/" + p).json()["status"] == "online")
    check("terminal session cannot restart", call(owner, "POST", "/sessions/" + sid + "/start").status_code == 409)
    check("cooldown survives terminal state", call("a", "POST", "/sessions", body).status_code == 409)
    # Real Firebase client REST access (not Admin SDK).
    root = f"http://127.0.0.1:8080/v1/projects/{PROJECT}/databases/(default)/documents"
    check("direct Firestore session read denied", http_json(root + "/service_sessions/" + sid, token=tokens[owner])[0] == 403)
    check("direct Firestore session write denied", http_json(root + "/service_sessions/" + sid, "PATCH", {"fields":{"status":{"stringValue":"active"}}}, tokens[owner])[0] == 403)
    # Test the explicitly configured namespace, using real client tokens.
    base = f"http://127.0.0.1:9000/presence/{p}"
    def client_rtdb(path, method, body=None, name=None):
        url = base + path + ".json?ns=" + RTDB_NAMESPACE
        if name:
            url += "&auth=" + tokens[name]
        status, result = http_json(url, method, body)
        print(f"RTDB {name or 'anonymous'} {method} {path}: HTTP {status} {str(result)[:200]}", flush=True)
        return status, result
    def denied(response):
        status, result = response
        return status in (401, 403) and isinstance(result, dict) and "permission denied" in str(result.get("error", "")).lower()
    check("RTDB anonymous read denied", denied(client_rtdb("/connections", "GET")))
    check("RTDB own professional connection read allowed", client_rtdb("/connections", "GET", name="pro")[0] == 200)
    check("RTDB own professional heartbeat allowed", client_rtdb("/last_seen", "PUT", {".sv": "timestamp"}, "pro")[0] == 200)
    check("RTDB outsider connection write denied", denied(client_rtdb("/connections/forged", "PUT", {"connected_at": {".sv": "timestamp"}}, "outsider")))
    check("RTDB forged professional status denied", denied(client_rtdb("/status", "PUT", "online", "outsider")))
    print(f"\n{passed} checks passed.")

def check_storage_application(application):
    writer = PdfWriter()
    writer.add_blank_page(width=72, height=72)
    output = BytesIO()
    writer.write(output)
    pdf = output.getvalue()
    settings = StorageSettings("test-bucket", "ap-south-1", "xoto", 300, 5 * 1024**2, 10 * 1024**2)
    with patch("services.s3_storage.storage_client") as mock_client:
        s3 = mock_client.return_value
        s3.generate_presigned_post.return_value = {"url": "https://example.invalid", "fields": {}}
        s3.generate_presigned_url.return_value = "https://example.invalid/download"
        s3.get_object.return_value = {
            "ContentLength": len(pdf), "ContentType": "application/pdf",
            "Body": StreamingBody(BytesIO(pdf), len(pdf)),
        }
        fastapi_app.dependency_overrides[get_storage] = lambda: S3Storage(settings)
        try:
            upload = call("applicant", "POST", "/storage/upload-url", {
                "original_name": "registration.pdf", "content_type": "application/pdf",
                "size_bytes": len(pdf), "purpose": "registration",
            })
            check("applicant can request temporary document upload permission", upload.status_code == 201)
            file_id = upload.json()["file_id"]
            file_ids.append(file_id)
            path = "/storage/" + file_id
            attached = {**application, "verification_file_ids": [file_id]}
            check("an application cannot attach a pending upload",
                  call("applicant", "POST", "/professionals/apply", attached).status_code == 422)
            check("completion validates the document against mocked S3",
                  call("applicant", "POST", path + "/complete").status_code == 200)
            check("admin cannot download an unattached document",
                  call("admin", "GET", path + "/download-url").status_code == 404)
            check("customer can apply once and attach a verified document",
                  call("applicant", "POST", "/professionals/apply", attached).status_code == 201
                  and call("applicant", "POST", "/professionals/apply", attached).status_code == 409)
            check("admin can access the submitted document",
                  call("admin", "GET", path + "/download-url").status_code == 200)
            check("applicant cannot remove a submitted document",
                  call("applicant", "DELETE", path).status_code == 409)
            firestore_url = f"http://127.0.0.1:8080/v1/projects/{PROJECT}/databases/(default)/documents/files/{file_id}"
            check("Firestore client cannot read or change storage metadata",
                  http_json(firestore_url, token=tokens["applicant"])[0] == 403
                  and http_json(firestore_url, "PATCH", {"fields": {"status": {"stringValue": "deleted"}}},
                                tokens["applicant"])[0] == 403)
        finally:
            fastapi_app.dependency_overrides.pop(get_storage, None)


def cleanup():
    # Only delete fixtures belonging to this unique run.
    for file_id in file_ids:
        db.collection("files").document(file_id).delete()
    for conversation_id in conversation_ids:
        conversation = db.collection("conversations").document(conversation_id)
        for message in conversation.collection("messages").stream():
            message.reference.delete()
        conversation.delete()
    for uid in uids:
        user = db.collection("users").document(uid)
        for snap in user.collection("session_request_gates").stream():
            snap.reference.delete()
        for snap in db.collection("service_sessions").where(filter=FieldFilter("client_id", "==", uid)).stream():
            snap.reference.delete()
        db.collection("professional_profiles").document(uid).delete()
        user.delete()
        rtdb.reference("presence/" + uid, app=firebase_app).delete()
        auth.delete_user(uid, app=firebase_app)

if __name__ == "__main__":
    try:
        run()
    finally:
        cleanup()
