import os
from typing import Literal
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException
from firebase_admin import db as rtdb
from firebase import app, db
from routes.auth import current_user, require_roles
from routes.professionals import approved, ProfileUpdate, update_profile

router = APIRouter(prefix="/presence", tags=["Presence"])


def professional_presence(uid: str, profile: dict) -> str:
    if profile.get("reservation"):
        return "busy"
    if profile.get("availability_status") != "available":
        return "away"
    url = os.getenv("FIREBASE_DATABASE_URL")
    if not url:
        raise HTTPException(503, "Realtime Database URL not configured")
    try:
        connections = rtdb.reference(f"presence/{uid}/connections", app=app, url=url).get()
    except Exception:
        raise HTTPException(503, "Presence service unavailable") from None
    return "online" if connections else "offline"


@router.get("/{uid}")
def get_presence(uid: str, user=Depends(current_user)):
    if not uid or any(c in uid for c in "/.#$[]"):
        raise HTTPException(400, "Invalid UID")
    from routes.sessions import recover_reservation
    recover_reservation(uid)
    profile = db.collection("professional_profiles").document(uid).get().to_dict()
    account = db.collection("users").document(uid).get().to_dict() or {}
    if not profile or not approved(profile) or account.get("account_status") != "active" or account.get("role") != "professional":
        raise HTTPException(404, "Professional not found")
    return {
        "professional_id": uid,
        "status": professional_presence(uid, profile),
        "availability_status": "available" if profile.get("availability_status") == "available" else "away",
    }


class PresenceUpdate(BaseModel):
    availability_status: Literal["available", "away"]


@router.patch("/me")
def update_presence(body: PresenceUpdate, user=Depends(require_roles("professional"))):
    """Update own availability; connection and reservation determine actual presence."""
    update_profile(ProfileUpdate(availability_status=body.availability_status), user=user)
    return {"professional_id": user["uid"], "availability_status": body.availability_status}
