"""Optional configuration, read only by storage requests."""

import os
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class StorageSettings:
    bucket: str
    region: str
    prefix: str
    expiry: int
    image_limit: int
    document_limit: int


def storage_settings() -> StorageSettings:
    if os.getenv("S3_ENABLED", "false").lower() != "true":
        raise ValueError("File storage is disabled")
    bucket = os.getenv("S3_BUCKET_NAME", "").strip()
    region = os.getenv("AWS_DEFAULT_REGION", "ap-south-1").strip()
    prefix = os.getenv("S3_OBJECT_PREFIX", "xoto/").strip().strip("/")
    try:
        expiry = int(os.getenv("S3_PRESIGNED_EXPIRY_SECONDS", "300"))
        images = int(os.getenv("S3_MAX_IMAGE_SIZE_MB", "5"))
        documents = int(os.getenv("S3_MAX_DOCUMENT_SIZE_MB", "10"))
        if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]", bucket):
            raise ValueError
        if not re.fullmatch(r"[a-z0-9-]+", region):
            raise ValueError
        if not re.fullmatch(r"[\w-]+(?:/[\w-]+)*", prefix) or len(prefix) > 128:
            raise ValueError
        if not (30 <= expiry <= 900 and 1 <= images <= 10 and 1 <= documents <= 20):
            raise ValueError
    except ValueError:
        raise ValueError("File storage configuration is incomplete or invalid") from None
    return StorageSettings(bucket, region, prefix, expiry, images * 1024**2, documents * 1024**2)
