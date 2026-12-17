from datetime import datetime, timezone
from typing import List, Optional, Literal, Annotated
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter
from firebase import db
from routes.auth import current_user, require_roles
from account_cache import directory_accounts, invalidate_account
from firestore_reads import read_batch, read_document, read_stream, transactional
from services.s3_storage import DOCUMENT_PURPOSES

router = APIRouter(prefix="/professionals", tags=["Professional Profiles"])
profiles = db.collection("professional_profiles")
ApplicantType = Literal["therapist", "companion"]
ApprovalStatus = Literal["pending", "approved", "rejected"]


class CompanionPrompt(BaseModel):
    question: str = Field(max_length=200)
    answer: str = Field(max_length=1000)


class ApplicationDetails(BaseModel):
    mood: Optional[str] = Field(default=None, max_length=60)
    prompts: List[CompanionPrompt] = Field(default_factory=list, max_length=2)


class Application(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    specialization: List[str] = Field(min_length=1, max_length=20)
    bio: str = Field(max_length=3000)
    qualifications: List[str] = Field(max_length=30)
    experience_years: Optional[int] = Field(default=None, ge=0, le=80)
    verification_document_paths: List[str] = Field(default_factory=list, max_length=20)
    verification_file_ids: List[Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")]] = Field(default_factory=list, max_length=20)
    applicant_type: Optional[ApplicantType] = None
    display_name: Optional[str] = Field(default=None, max_length=60)
    languages: List[Annotated[str, Field(max_length=60)]] = Field(default_factory=list, max_length=30)
    registration_number: Optional[str] = Field(default=None, max_length=80)
    additional_data: ApplicationDetails = Field(default_factory=ApplicationDetails)

class ProfileUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=120)
    specialization: Optional[List[str]] = Field(default=None, min_length=1, max_length=20)
    bio: Optional[str] = Field(default=None, max_length=3000)
    availability_status: Optional[Literal["available", "away"]] = None
    pricing_model: Optional[Literal["per_minute", "fixed_price"]] = None
    audio_call_enabled: Optional[bool] = None
    video_call_enabled: Optional[bool] = None
    audio_price_per_minute: Optional[int] = Field(default=None, strict=True, gt=0, le=2**53 - 1)
    video_price_per_minute: Optional[int] = Field(default=None, strict=True, gt=0, le=2**53 - 1)
    audio_fixed_price: Optional[int] = Field(default=None, strict=True, gt=0, le=2**53 - 1)
    video_fixed_price: Optional[int] = Field(default=None, strict=True, gt=0, le=2**53 - 1)


RATE_FIELDS = {"audio_price_per_minute", "video_price_per_minute", "audio_fixed_price", "video_fixed_price"}
PRICING_FIELDS = RATE_FIELDS | {"pricing_model", "audio_call_enabled", "video_call_enabled"}


def validate_rates(profile):
    model = profile.get("pricing_model")
    if model not in ("per_minute", "fixed_price"):
        raise HTTPException(422, "Choose per-minute or fixed pricing")
    suffix = "price_per_minute" if model == "per_minute" else "fixed_price"
    enabled = [mode for mode in ("audio", "video") if profile.get(f"{mode}_call_enabled") is True]
    if not enabled:
        raise HTTPException(422, "Enable at least one call mode")
    for mode in enabled:
        amount = profile.get(f"{mode}_{suffix}")
        if type(amount) is not int or not 0 < amount <= 2**53 - 1:
            raise HTTPException(422, f"Enter a valid {mode} rate in paise")

def approved(p):
    return p.get("approval_status") == "approved" and p.get("verification_status") == "verified"

def public_profile(p, account, uid):
    fields = ("professional_id", "title", "specialization", "bio", "photo_path", "photo_file_id",
              "qualifications", "experience_years", "availability_status",
              "rating_average", "rating_count", "is_therapist", "audio_call_enabled", "video_call_enabled")
    result = {k: p.get(k) for k in fields}
    result["professional_id"] = uid
    name = p.get("display_name") or (account.get("display_name") if p.get("is_therapist") is True else None)
    result["display_name"] = name if isinstance(name, str) else None
    result["languages"] = [value for value in p["languages"] if isinstance(value, str)] if isinstance(p.get("languages"), list) else []
    registration = p.get("registration_number")
    result["registration_number"] = registration if isinstance(registration, str) else None
    result["rates"] = {}
    model = p.get("pricing_model")
    if model in ("per_minute", "fixed_price") and p.get("currency") == "INR":
        suffix = "_price_per_minute" if model == "per_minute" else "_fixed_price"
        for mode in ("audio", "video"):
            amount = p.get(mode + suffix)
            if p.get(mode + "_call_enabled") is True and type(amount) is int and 0 <= amount <= 2**53 - 1:
                result["rates"][mode] = {"amount_paise": amount, "model": model}
    return result


def public_directory_accounts(ids):
    def load(missing):
        accounts = {}
        for document in read_batch(db, [db.collection("users").document(uid) for uid in missing]):
            data = document.to_dict() or {}
            if data.get("role") == "professional" and data.get("account_status") == "active":
                accounts[document.id] = {key: data.get(key) for key in ("role", "account_status", "display_name")}
        return accounts
    return directory_accounts.get_many(ids, load)


def directory_profile(snapshot, therapists_only, accounts=None):
    profile = snapshot.to_dict()
    if not profile or not approved(profile) or (therapists_only and profile.get("is_therapist") is not True):
        return None
    accounts = public_directory_accounts([snapshot.id]) if accounts is None else accounts
    account = accounts.get(snapshot.id, {})
    if account.get("account_status") == "active" and account.get("role") == "professional":
        return public_profile(profile, account, snapshot.id)
    return None


def valid_directory_id(value):
    return bool(value and value not in (".", "..") and "/" not in value and len(value) <= 128)

@router.post("/apply", status_code=201)
def apply(body: Application, user=Depends(require_roles("user"))):
    uid = user["uid"]
    for path in body.verification_document_paths:
        parts = path.split("/")
        if len(parts) != 3 or parts[:2] != ["verifications", uid] or parts[2] in ("", ".", ".."):
            raise HTTPException(422, "Invalid verification path")
    data = body.model_dump()
    data.update(professional_id=uid, user_id=uid, photo_path=None,
                verification_status="pending", approval_status="pending",
                pricing_model="per_minute", currency="INR",
                audio_price_per_minute=None, video_price_per_minute=None,
                audio_fixed_price=None, video_fixed_price=None,
                audio_call_enabled=False, video_call_enabled=False, bidding_enabled=False,
                availability_status="away", reservation=None, rating_average=None,
                rating_count=0, audio_call_time=None, video_call_time=None,
                is_therapist=False,
                created_at=firestore.SERVER_TIMESTAMP, updated_at=firestore.SERVER_TIMESTAMP)
    from google.api_core.exceptions import AlreadyExists
    ids = body.verification_file_ids
    if len(set(ids)) != len(ids) or len(ids) + len(body.verification_document_paths) > 20:
        raise HTTPException(422, "Submit up to 20 distinct verification documents")

    @transactional
    def attach_and_create(transaction):
        files = db.collection("files")
        for file_id in ids:
            file = read_document(files.document(file_id), transaction=transaction).to_dict() or {}
            if (file.get("owner_uid") != uid or file.get("status") != "uploaded"
                    or file.get("purpose") not in DOCUMENT_PURPOSES):
                raise HTTPException(422, "Invalid verification file")
        transaction.create(profiles.document(uid), data)

    try:
        if ids:
            attach_and_create(db.transaction())
        else:
            profiles.document(uid).create(data)
    except AlreadyExists:
        raise HTTPException(409, "Application already exists")
    return {"professional_id": uid, "approval_status": "pending"}

@router.get("/me")
def own_profile(user=Depends(current_user)):
    snap = read_document(profiles.document(user["uid"]))
    if not snap.exists:
        raise HTTPException(404, "Professional profile not found")
    return snap.to_dict()

@router.patch("/me")
def update_profile(body: ProfileUpdate, user=Depends(require_roles("professional"))):
    ref = profiles.document(user["uid"])
    changes = body.model_dump(exclude_none=True)
    for field in body.model_fields_set & RATE_FIELDS:
        if getattr(body, field) is None:
            changes[field] = None
    pricing_changed = bool(changes.keys() & PRICING_FIELDS)
    if pricing_changed:
        changes["currency"] = "INR"

    @transactional
    def update(transaction):
        snap = read_document(ref, transaction=transaction)
        if not snap.exists:
            raise HTTPException(404, "Professional profile not found")
        profile = snap.to_dict()
        if not approved(profile):
            raise HTTPException(403, "Approved and verified profile required")
        if pricing_changed:
            validate_rates({**profile, **changes})
        if changes:
            transaction.update(ref, {**changes, "updated_at": firestore.SERVER_TIMESTAMP})
    update(db.transaction())
    return {"status": "updated"}

@router.get("")
def list_professionals(limit: int = Query(20, ge=1, le=100),
                       cursor: Optional[str] = None,
                       therapists_only: bool = False,
                       user=Depends(current_user)):
    query = profiles.where(filter=FieldFilter("approval_status", "==", "approved")).order_by("__name__")
    if cursor is not None:
        if not valid_directory_id(cursor):
            raise HTTPException(400, "Invalid cursor")
        query = query.start_after({"__name__": profiles.document(cursor)})
    docs = list(read_stream(query.limit(limit + 1)))
    items = []
    eligible = [doc for doc in docs[:limit] if approved(doc.to_dict() or {})
                and (not therapists_only or (doc.to_dict() or {}).get("is_therapist") is True)]
    accounts = public_directory_accounts([doc.id for doc in eligible])
    for doc in eligible:
        item = directory_profile(doc, therapists_only, accounts)
        if item is not None:
            items.append(item)
    return {"items": items, "next_cursor": docs[limit-1].id if len(docs) > limit else None}


@router.get("/directory/{uid}")
def get_professional(uid: str, user=Depends(current_user)):
    if not valid_directory_id(uid):
        raise HTTPException(404, "Professional not found")
    item = directory_profile(read_document(profiles.document(uid)), therapists_only=True)
    if item is None:
        raise HTTPException(404, "Professional not found")
    return item


class Review(BaseModel):
    decision: Literal["approve", "reject"]
    reason: str = Field(min_length=1, max_length=1000)

@router.get("/admin/pending")
def pending_applications(limit: int = Query(20, ge=1, le=100),
                         user=Depends(require_roles("admin"))):
    docs = read_stream(profiles.where(filter=FieldFilter("approval_status", "==", "pending")).limit(limit))
    return {"items": [doc.to_dict() for doc in docs]}


@router.get("/admin/applications")
def list_applications(status: Optional[ApprovalStatus] = None,
                      limit: int = Query(100, ge=1, le=100),
                      user=Depends(require_roles("admin"))):
    by_status = {
        value: profiles.where(filter=FieldFilter("approval_status", "==", value))
        for value in ("pending", "approved", "rejected")
    }
    query = by_status[status] if status else profiles
    docs = list(read_stream(query.order_by("__name__").limit(limit)))
    users = db.collection("users")
    accounts = {
        account.id: account.to_dict() for account in read_batch(db, [users.document(doc.id) for doc in docs])
        if account.exists
    } if docs else {}
    fields = ("applicant_type", "title", "qualifications", "specialization", "bio", "experience_years",
              "languages", "registration_number", "verification_document_paths", "verification_file_ids", "additional_data",
              "approval_status", "review_reason", "created_at")
    items = []
    for doc in docs:
        profile = doc.to_dict()
        account = accounts.get(doc.id, {})
        item = {field: profile.get(field) for field in fields}
        item.update(professional_id=doc.id, email=account.get("email"),
                    display_name=profile.get("display_name") or account.get("display_name"))
        if item["applicant_type"] is None and profile.get("is_therapist") is True:
            item["applicant_type"] = "therapist"
        items.append(item)
    result = {"items": items}
    if status is None:
        counts = {value: rule.count().get()[0][0].value for value, rule in by_status.items()}
        result["counts"] = {"total": profiles.count().get()[0][0].value, **counts}
    return result


class ApplicantTypeChange(BaseModel):
    applicant_type: ApplicantType
    consent: Literal[True]


@router.patch("/admin/{uid}/applicant-type")
def change_applicant_type(uid: str, body: ApplicantTypeChange, user=Depends(require_roles("admin"))):
    if not valid_directory_id(uid) or uid == user["uid"]:
        raise HTTPException(400, "Invalid applicant")
    ref = profiles.document(uid)

    @transactional
    def change(transaction):
        profile = read_document(ref, transaction=transaction).to_dict()
        if not profile:
            raise HTTPException(404, "Applicant not found")
        if profile.get("approval_status") != "pending":
            raise HTTPException(409, "Application already reviewed")
        transaction.update(ref, {"applicant_type": body.applicant_type, "applicant_type_changed_by": user["uid"],
                                 "updated_at": firestore.SERVER_TIMESTAMP})

    change(db.transaction())
    return {"professional_id": uid, "applicant_type": body.applicant_type}


@router.patch("/admin/{uid}/review")
def review_application(uid: str, body: Review, user=Depends(require_roles("admin"))):
    from firebase_admin import auth
    from firebase import app
    if not uid or "/" in uid or uid == user["uid"]:
        raise HTTPException(400, "Invalid applicant")
    ref = profiles.document(uid)
    account = db.collection("users").document(uid)
    @transactional
    def review(transaction):
        profile = read_document(ref, transaction=transaction).to_dict()
        person = read_document(account, transaction=transaction).to_dict()
        if not profile or not person:
            raise HTTPException(404, "Applicant not found")
        if person.get("account_status") != "active" or person.get("role") not in ("user", "professional"):
            raise HTTPException(409, "Applicant account is not eligible")
        if profile.get("approval_status") != "pending":
            raise HTTPException(409, "Application already reviewed")
        accepted = body.decision == "approve"
        applicant_type = profile.get("applicant_type")
        changes = {
            "approval_status": "approved" if accepted else "rejected",
            "verification_status": "verified" if accepted else "rejected",
            "reviewed_by": user["uid"], "review_reason": body.reason,
            "reviewed_at": firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP
        }
        if accepted and applicant_type in ("therapist", "companion"):
            if applicant_type == "therapist":
                if not profile.get("qualifications"):
                    raise HTTPException(409, "A registered professional needs qualifications before approval")
                if not profile.get("registration_number"):
                    files = db.collection("files")
                    registration_uploaded = False
                    for file_id in profile.get("verification_file_ids") or []:
                        document = read_document(files.document(file_id), transaction=transaction).to_dict() or {}
                        if (document.get("owner_uid") == uid and document.get("status") == "uploaded"
                                and document.get("purpose") == "registration"):
                            registration_uploaded = True
                            break
                    if not registration_uploaded:
                        raise HTTPException(409, "A registration certificate is required before approval")
            changes["is_therapist"] = applicant_type == "therapist"
        transaction.update(ref, changes)
        if accepted:
            transaction.update(account, {"role": "professional", "updated_at": firestore.SERVER_TIMESTAMP})
    review(db.transaction())
    invalidate_account(uid)
    if body.decision == "approve":
        try:
            claims = auth.get_user(uid, app=app).custom_claims or {}
            auth.set_custom_user_claims(uid, {**claims, "role": "professional"}, app=app)
        except Exception:
            raise HTTPException(503, "Review saved; role synchronization required. Use admin sync endpoint.")
    return {"professional_id": uid, "approval_status": "approved" if body.decision == "approve" else "rejected"}

@router.post("/admin/{uid}/sync-role")
def sync_professional_role(uid: str, user=Depends(require_roles("admin"))):
    from firebase_admin import auth
    from firebase import app
    if not uid or "/" in uid:
        raise HTTPException(400, "Invalid applicant")
    profile = read_document(profiles.document(uid)).to_dict() or {}
    person = read_document(db.collection("users").document(uid)).to_dict() or {}
    if not approved(profile) or person.get("role") != "professional" or person.get("account_status") != "active":
        raise HTTPException(409, "Approved active professional required")
    claims = auth.get_user(uid, app=app).custom_claims or {}
    auth.set_custom_user_claims(uid, {**claims, "role": "professional"}, app=app)
    return {"status": "synchronized", "professional_id": uid}
