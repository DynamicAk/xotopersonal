from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from firebase_admin import auth, exceptions
from firebase import app
from db_utils.dql import get_document, query_documents
from db_utils.dml import insert_document, update_document, SERVER_TIMESTAMP
from google.api_core.exceptions import AlreadyExists
from pydantic import BaseModel, ConfigDict, StringConstraints
from typing import Annotated
from urllib.parse import urlsplit

router = APIRouter(prefix="/auth", tags=["Authentication"])
bearer = HTTPBearer(auto_error=False)

def verified_identity(credentials: HTTPAuthorizationCredentials = Depends(bearer)):
    if credentials is None:
        raise HTTPException(401, "Firebase ID token required", headers={"WWW-Authenticate": "Bearer"})
    try:
        claims = auth.verify_id_token(credentials.credentials, app=app, check_revoked=True)
    except (auth.InvalidIdTokenError, auth.RevokedIdTokenError, auth.UserDisabledError, ValueError):
        raise HTTPException(401, "Invalid or expired token", headers={"WWW-Authenticate": "Bearer"})
    except exceptions.FirebaseError:
        raise HTTPException(503, "Authentication service unavailable")
    if claims.get("firebase", {}).get("sign_in_provider") not in {"password", "google.com"}:
        raise HTTPException(403, "Sign in with Google or email and password")
    if claims.get("email_verified") is not True or not claims.get("email"):
        raise HTTPException(403, "Verified email required")
    return claims


def current_user(claims=Depends(verified_identity)):
    uid = claims["uid"]
    try:
        profile = get_document("users", uid)
    except Exception:
        raise HTTPException(503, "Account service unavailable")
    if not profile or profile.get("user_id") != uid or profile.get("account_status") != "active":
        raise HTTPException(403, "Active user profile required")
    role = profile.get("role")
    if role not in {"user", "professional", "admin"}:
        raise HTTPException(403, "Invalid account role")
    if claims.get("role", "user") != role:
        raise HTTPException(403, "Role claim mismatch")
    return {"uid": uid, "role": role, "account_status": "active"}

def require_roles(*roles):
    def guard(user=Depends(current_user)):
        if user["role"] not in roles:
            raise HTTPException(403, "Insufficient permissions")
        return user
    return guard

@router.get("/health")
def auth_health():
    return {"status": "ok", "module": "authentication"}

@router.get("/me")
def me(user=Depends(current_user)):
    return user

@router.get("/admin-check")
def admin_check(user=Depends(require_roles("admin"))):
    return {"status": "authorized", "role": user["role"]}


users_router = APIRouter(prefix="/users", tags=["Users"])


@users_router.get("")
def list_users(limit: int = Query(100, ge=1, le=100), user=Depends(require_roles("admin"))):
    page = query_documents("users", limit=limit)
    fields = ("display_name", "email", "role", "account_status", "created_at")
    return {"items": [
        {"uid": item["id"], **{field: item["data"].get(field) for field in fields}}
        for item in page["items"]
    ]}


class ProfileInitialization(BaseModel):
    model_config = ConfigDict(extra="forbid")


def google_photo(claims):
    picture = claims.get("picture")
    if claims.get("firebase", {}).get("sign_in_provider") != "google.com" or not isinstance(picture, str):
        return None
    try:
        url = urlsplit(picture)
        if url.scheme == "https" and not url.username and url.hostname and url.hostname.endswith(".googleusercontent.com"):
            return picture
    except ValueError:
        pass
    return None


@users_router.post("/me")
def initialize_profile(body: ProfileInitialization | None = None, claims=Depends(verified_identity)):
    """Idempotently provision an ordinary account from verified Firebase identity."""
    uid = claims["uid"]
    try:
        profile = get_document("users", uid)
        if profile is None:
            if claims.get("role", "user") != "user":
                raise HTTPException(403, "Privileged account requires administrator provisioning")
            try:
                insert_document("users", uid, {
                    "user_id": uid,
                    "email": claims["email"],
                    "phone": claims.get("phone_number"),
                    "display_name": claims.get("name") or "",
                    "profile_completed": False,
                    "google_photo_url": google_photo(claims),
                    "role": "user",
                    "account_status": "active",
                    "created_at": SERVER_TIMESTAMP,
                    "updated_at": SERVER_TIMESTAMP,
                })
            except AlreadyExists:
                pass  # Concurrent initialization won; never overwrite it.
            profile = get_document("users", uid)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(503, "Account service unavailable")
    if not profile or profile.get("user_id") != uid or profile.get("account_status") != "active":
        raise HTTPException(403, "Active user profile required")
    role = profile.get("role")
    if role not in {"user", "professional", "admin"} or claims.get("role", "user") != role:
        raise HTTPException(403, "Role claim mismatch")
    return {"uid": uid, "role": role, "account_status": "active",
            "profile_setup_required": role == "user" and profile.get("profile_completed") is False}


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    display_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
    phone: Annotated[str, StringConstraints(pattern=r"^\+[1-9][0-9]{6,14}$")] | None = None
    remove_google_photo: bool = False


@users_router.get("/me")
def get_profile(user=Depends(current_user)):
    try:
        profile = get_document("users", user["uid"])
    except Exception:
        raise HTTPException(503, "Account service unavailable")
    if not profile:
        raise HTTPException(403, "Active user profile required")
    return {
        **user,
        **{field: profile.get(field) for field in ("display_name", "email", "phone", "photo_file_id", "google_photo_url")},
        "profile_completed": profile.get("profile_completed") is True,
    }


@users_router.patch("/me")
def update_profile(body: ProfileUpdate, user=Depends(require_roles("user"))):
    changes = {"display_name": body.display_name, "profile_completed": True, "updated_at": SERVER_TIMESTAMP}
    if "phone" in body.model_fields_set:
        changes["phone"] = body.phone
    if body.remove_google_photo:
        changes["google_photo_url"] = None
    try:
        update_document("users", user["uid"], changes)
    except Exception:
        raise HTTPException(503, "Account service unavailable")
    return get_profile(user)
