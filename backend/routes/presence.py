import os
from typing import Literal
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException
from firebase_admin import db as rtdb
from firebase import app, db
from routes.auth import current_user, require_roles
from routes.professionals import approved, ProfileUpdate, update_profile

router = APIRouter(prefix="/presence", tags=["Presence"])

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
    url = os.getenv("FIREBASE_DATABASE_URL")
    if not url:
        raise HTTPException(503, "Realtime Database URL not configured")
    try:
        data = rtdb.reference(f"presence/{uid}", app=app, url=url).get() or {}
    except Exception:
        raise HTTPException(503, "Presence service unavailable")
    reservation = profile.get("reservation") or {}
    # Fail closed: any outstanding server reservation blocks availability
    if reservation:
        status = "busy"
    elif not data.get("connections"):
        status = "offline"
    elif profile.get("availability_status") != "available":
        status = "away"
    else:
        status = "online"
    return {"professional_id": uid, "status": status}


class PresenceUpdate(BaseModel):
    availability_status: Literal["available", "away"]


@router.patch("/me")
def update_presence(body: PresenceUpdate, user=Depends(require_roles("professional"))):
    """Update own availability; connection and reservation determine actual presence."""
    update_profile(ProfileUpdate(availability_status=body.availability_status), user=user)
    return {"professional_id": user["uid"], "availability_status": body.availability_status}
