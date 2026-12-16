from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import PurePath
from typing import Literal
from uuid import UUID, uuid4

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, Depends, HTTPException, Response
from firebase_admin import firestore
from pydantic import BaseModel, ConfigDict, Field

from config import storage_settings
from firebase import db
from routes.auth import current_user
from routes.professionals import approved, directory_profile
from services.s3_storage import DOCUMENT_PURPOSES, DOCUMENT_TYPES, IMAGE_TYPES, InvalidUpload, S3Storage

router = APIRouter(prefix="/storage", tags=["Storage"])
files = db.collection("files")
profiles = db.collection("professional_profiles")
users = db.collection("users")
timestamp = firestore.SERVER_TIMESTAMP
PROFILE_PURPOSES = {"client_profile", "therapist_profile", "companion_profile"}


class UploadRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    original_name: str = Field(min_length=1, max_length=255)
    content_type: str = Field(max_length=100)
    size_bytes: int = Field(gt=0, strict=True)
    purpose: Literal["client_profile", "therapist_profile", "companion_profile",
                     "verification", "certificate", "registration"]


@contextmanager
def s3_call(missing_status=503):
    try:
        yield
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") in {"NoSuchKey", "404", "NotFound"} and missing_status != 503:
            raise HTTPException(missing_status, "Upload has not reached storage yet") from None
        raise HTTPException(503, "File storage is unavailable") from None
    except (BotoCoreError, OSError):
        raise HTTPException(503, "File storage is unavailable") from None


def get_storage():
    try:
        settings = storage_settings()
    except ValueError as error:
        raise HTTPException(503, str(error)) from None
    try:
        with s3_call():
            storage = S3Storage(settings)
            storage.check_configuration()
            return storage
    except ValueError as error:
        raise HTTPException(503, str(error)) from None


def profile_target(purpose, user, transaction=None):
    uid = user["uid"]
    if purpose in DOCUMENT_PURPOSES:
        if user["role"] != "user":
            raise HTTPException(403, "Only applicants may upload verification documents")
        return None
    if purpose == "client_profile" and user["role"] == "user":
        return users.document(uid)
    if purpose in {"therapist_profile", "companion_profile"} and user["role"] == "professional":
        ref = profiles.document(uid)
        profile = ref.get(transaction=transaction).to_dict() or {}
        expected = "therapist_profile" if profile.get("is_therapist") is True else "companion_profile"
        if approved(profile) and purpose == expected:
            return ref
    raise HTTPException(403, "This account cannot upload that profile image")


def read_file(ref, transaction=None):
    file = ref.get(transaction=transaction).to_dict()
    if not file:
        raise HTTPException(404, "File not found")
    return file


def require_owner(file, user):
    if file["owner_uid"] != user["uid"]:
        raise HTTPException(404, "File not found")


@router.get("/status")
def status(response: Response, user=Depends(current_user), storage=Depends(get_storage)):
    response.headers["Cache-Control"] = "no-store"
    if user["role"] == "user":
        profile = users.document(user["uid"]).get().to_dict() or {}
    elif user["role"] == "professional":
        profile = profiles.document(user["uid"]).get().to_dict() or {}
    else:
        profile = {}
    return {"enabled": True, "max_image_bytes": storage.settings.image_limit,
            "max_document_bytes": storage.settings.document_limit,
            "photo_file_id": profile.get("photo_file_id")}


@router.post("/upload-url", status_code=201)
def upload_url(body: UploadRequest, response: Response, user=Depends(current_user), storage=Depends(get_storage)):
    profile_target(body.purpose, user)
    document = body.purpose in DOCUMENT_PURPOSES
    allowed = DOCUMENT_TYPES if document else IMAGE_TYPES
    name = body.original_name.strip()
    extension = PurePath(name).suffix.lower()
    if ("/" in name or "\\" in name or any(ord(char) < 32 for char in name)
            or body.content_type not in allowed or extension not in allowed[body.content_type][1]):
        raise HTTPException(422, "Unsupported file extension or content type")
    limit = storage.settings.document_limit if document else storage.settings.image_limit
    if body.size_bytes > limit:
        raise HTTPException(422, "File exceeds the size limit")

    file_id = uuid4().hex
    key = storage.staging_key(file_id)
    with s3_call():
        permission = storage.upload(key, body.content_type, body.size_bytes)
    files.document(file_id).create({
        **body.model_dump(), "original_name": name, "extension": extension,
        "file_id": file_id, "owner_uid": user["uid"], "object_key": None,
        "bucket": storage.settings.bucket, "staging_key": key, "status": "pending",
        "created_at": timestamp, "updated_at": timestamp,
        "upload_expires_at": datetime.now(timezone.utc) + timedelta(seconds=storage.settings.expiry),
    })
    response.headers["Cache-Control"] = "no-store"
    return {"file_id": file_id, **permission, "expires_in": storage.settings.expiry}


def file_ref(file_id: UUID):
    return files.document(file_id.hex)


def check_bucket(file, storage):
    if file["bucket"] != storage.settings.bucket:
        raise HTTPException(503, "File storage bucket has changed")


@router.post("/{file_id}/complete")
def complete(file_id: UUID, user=Depends(current_user), storage=Depends(get_storage)):
    ref = file_ref(file_id)
    file = read_file(ref)
    require_owner(file, user)
    check_bucket(file, storage)
    if file["status"] == "uploaded":
        return {"file_id": file_id.hex, "status": "uploaded"}
    if file["status"] != "pending":
        raise HTTPException(409, "Request new upload permission")
    if datetime.now(timezone.utc) > file["upload_expires_at"] + timedelta(minutes=5):
        raise HTTPException(409, "Upload permission expired")
    profile_target(file["purpose"], user)

    try:
        with s3_call(missing_status=409):
            key = storage.verify_and_store(file)
    except InvalidUpload as error:
        @firestore.transactional
        def fail(transaction):
            if read_file(ref, transaction)["status"] == "pending":
                transaction.update(ref, {"status": "failed", "updated_at": timestamp})
        fail(db.transaction())
        raise HTTPException(422, str(error)) from None

    @firestore.transactional
    def publish(transaction):
        current = read_file(ref, transaction)
        if current["status"] != "pending":
            return current["status"]
        target = profile_target(file["purpose"], user, transaction)
        if target:
            changes = {"photo_file_id": file_id.hex, "updated_at": timestamp}
            if file["purpose"] == "client_profile":
                changes["google_photo_url"] = None
            transaction.update(target, changes)
        transaction.update(ref, {"object_key": key, "status": "uploaded", "updated_at": timestamp})
        return "published"

    result = publish(db.transaction())
    if result != "published":
        with s3_call():
            storage.delete(key)
        if result != "uploaded":
            raise HTTPException(409, "Upload is no longer pending")
    return {"file_id": file_id.hex, "status": "uploaded"}


def may_download(file, user):
    uid = file["owner_uid"]
    if user["uid"] == uid:
        return True
    if file["purpose"] == "client_profile":
        return False
    snapshot = profiles.document(uid).get()
    profile = snapshot.to_dict() or {}
    if file["purpose"] in DOCUMENT_PURPOSES:
        return user["role"] == "admin" and file["file_id"] in (profile.get("verification_file_ids") or [])
    return (file["file_id"] == profile.get("photo_file_id")
            and directory_profile(snapshot, therapists_only=False) is not None)


@router.get("/{file_id}/download-url")
def download_url(file_id: UUID, response: Response, user=Depends(current_user), storage=Depends(get_storage)):
    file = read_file(file_ref(file_id))
    if file["status"] != "uploaded" or not may_download(file, user):
        raise HTTPException(404, "File not found")
    check_bucket(file, storage)
    with s3_call():
        url = storage.download(file, inline=file["purpose"] in PROFILE_PURPOSES)
    response.headers["Cache-Control"] = "no-store"
    return {"url": url, "expires_in": storage.settings.expiry, "original_name": file["original_name"]}


@router.delete("/{file_id}", status_code=204)
def delete(file_id: UUID, user=Depends(current_user), storage=Depends(get_storage)):
    ref = file_ref(file_id)

    @firestore.transactional
    def unpublish(transaction):
        file = read_file(ref, transaction)
        require_owner(file, user)
        check_bucket(file, storage)
        if file["status"] in {"deleting", "deleted"}:
            return file
        purpose = file["purpose"]
        target = users.document(user["uid"]) if purpose == "client_profile" else profiles.document(user["uid"])
        profile = target.get(transaction=transaction).to_dict() or {}
        if purpose in DOCUMENT_PURPOSES:
            if file_id.hex in (profile.get("verification_file_ids") or []):
                raise HTTPException(409, "This file is attached to an application")
        elif profile.get("photo_file_id") == file_id.hex:
            transaction.update(target, {"photo_file_id": None, "updated_at": timestamp})
        transaction.update(ref, {"status": "deleting", "updated_at": timestamp})
        return file

    file = unpublish(db.transaction())
    if file["status"] != "deleted":
        with s3_call():
            if file["object_key"]:
                storage.delete(file["object_key"])
            storage.delete(file["staging_key"])
        ref.update({"status": "deleted", "updated_at": timestamp})
    return Response(status_code=204)
