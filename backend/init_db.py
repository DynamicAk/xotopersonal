"""Initialize a single existing development test user's Firestore profile."""
import argparse
import json
from pathlib import Path

import firebase_admin
from firebase_admin import auth, firestore

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--uid", required=True, help="Existing test user Firebase UID")
    parser.add_argument("--project-id", required=True, help="Exact development Firebase project ID")
    parser.add_argument("--apply", action="store_true", help="Write missing fields; default is preview")
    args = parser.parse_args()
    from firebase import db, app
    if app.project_id != args.project_id:
        raise SystemExit("Project ID mismatch; no writes performed.")
    schema = json.loads(Path(__file__).with_name("schema.json").read_text(encoding="utf-8"))
    if schema.get("_metadata", {}).get("version") != "2.0":
        raise SystemExit("Expected V7 schema v2.0; no writes performed.")
    user = auth.get_user(args.uid, app=app)
    if user.disabled or not user.email:
        raise SystemExit("Use an enabled email-based development test account.")
    ref = db.collection("users").document(user.uid)
    defaults = {
        "user_id": user.uid,
        "display_name": user.display_name or "",
        "phone": user.phone_number,
        "email": user.email,
        "role": "user",
        "account_status": "active",
        "created_at": firestore.SERVER_TIMESTAMP,
        "updated_at": firestore.SERVER_TIMESTAMP,
    }
    if set(defaults) != set(schema["users"]):
        raise SystemExit("User schema changed; review initializer.")
    def missing(snapshot):
        existing = snapshot.to_dict() or {}
        if existing.get("role", "user") != "user" or existing.get("account_status", "active") != "active":
            raise ValueError("Only ordinary active test users are supported.")
        if existing.get("user_id", user.uid) != user.uid:
            raise ValueError("Existing user ID mismatch.")
        return {key: value for key, value in defaults.items() if key not in existing}
    print("Project:", app.project_id)
    print("Schema collection paths:", ", ".join(key for key in schema if not key.startswith("_")))
    if not args.apply:
        print("Preview; missing user fields:", ", ".join(missing(ref.get())) or "none")
        print("No writes performed. Use --apply only for the intended development test user.")
        return
    @firestore.transactional
    def initialize(transaction):
        fields = missing(ref.get(transaction=transaction))
        if fields:
            fields["updated_at"] = firestore.SERVER_TIMESTAMP
            transaction.set(ref, fields, merge=True)
        return sorted(fields)
    changed = initialize(db.transaction())
    print("Committed fields:", ", ".join(changed) or "none; already initialized")
    print("Other collections will be created when their first real test records are written.")

if __name__ == "__main__":
    main()
