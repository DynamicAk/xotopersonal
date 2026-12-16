import json
import os

import firebase_admin
from firebase_admin import credentials, firestore
from google.auth.credentials import AnonymousCredentials

from dotenv import load_dotenv
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

class EmulatorCredential(credentials.Base):
    def get_credential(self):
        return AnonymousCredentials()

try:
    app = firebase_admin.get_app()
except ValueError:
    project_id = os.getenv("FIREBASE_PROJECT_ID")
    options = {key: value for key, value in {
        "projectId": project_id,
        "databaseURL": os.getenv("FIREBASE_DATABASE_URL"),
    }.items() if value}
    emulator_hosts = [
        os.getenv("FIREBASE_AUTH_EMULATOR_HOST"),
        os.getenv("FIRESTORE_EMULATOR_HOST"),
        os.getenv("FIREBASE_DATABASE_EMULATOR_HOST"),
    ]
    
    # Support Firebase credentials from environment variable (for Render/cloud deployment)
    firebase_credentials_json = os.getenv("FIREBASE_CREDENTIALS_JSON")
    if firebase_credentials_json:
        try:
            cred_dict = json.loads(firebase_credentials_json)
            credential = credentials.Certificate(cred_dict)
        except json.JSONDecodeError:
            raise RuntimeError("FIREBASE_CREDENTIALS_JSON is not valid JSON")
    else:
        # Fallback to Application Default Credentials (for local development)
        credential = credentials.ApplicationDefault()
    
    if any(emulator_hosts):
        if not (project_id and project_id.startswith("demo-") and all(
            host and host.rsplit(":", 1)[0] in {"localhost", "127.0.0.1"}
            for host in emulator_hosts
        )):
            raise RuntimeError("Local Firebase emulators require a demo project and all three loopback hosts.")
        credential = EmulatorCredential()
    
    app = firebase_admin.initialize_app(credential, options)

db = firestore.client(app=app)
