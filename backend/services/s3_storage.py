"""S3 transport and bounded file validation."""

from functools import lru_cache
from io import BytesIO
from time import monotonic
from urllib.parse import quote
from uuid import uuid4

from config import StorageSettings

DOCUMENT_PURPOSES = {"verification", "certificate", "registration"}
IMAGE_TYPES = {
    "image/jpeg": ("JPEG", {".jpg", ".jpeg"}),
    "image/png": ("PNG", {".png"}),
    "image/webp": ("WEBP", {".webp"}),
}
DOCUMENT_TYPES = {
    **{mime: IMAGE_TYPES[mime] for mime in ("image/jpeg", "image/png")},
    "application/pdf": ("PDF", {".pdf"}),
}


class InvalidUpload(ValueError):
    pass


@lru_cache(maxsize=1)
def storage_client(region):
    import boto3
    from botocore.config import Config
    from botocore.exceptions import NoCredentialsError

    session = boto3.Session()
    if session.get_credentials() is None:
        raise NoCredentialsError()
    return session.client("s3", region_name=region, config=Config(
        signature_version="s3v4", connect_timeout=5, read_timeout=15,
        retries={"total_max_attempts": 2},
    ))


@lru_cache(maxsize=8)
def check_bucket_region(region, bucket, minute):
    # Cache successful checks only. The time key limits stale configuration results.
    actual = storage_client(region).get_bucket_location(Bucket=bucket)["LocationConstraint"]
    if {"EU": "eu-west-1", None: "us-east-1"}.get(actual, actual) != region:
        raise ValueError("Storage bucket region does not match AWS_DEFAULT_REGION")


def validate_content(data, mime):
    from PIL import Image
    from pypdf import PdfReader

    try:
        if mime == "application/pdf":
            if not data.startswith(b"%PDF-") or not data.rstrip().endswith(b"%%EOF"):
                raise InvalidUpload
            pdf = PdfReader(BytesIO(data), strict=True)
            if pdf.is_encrypted or not 1 <= len(pdf.pages) <= 200:
                raise InvalidUpload
        else:
            expected_format = IMAGE_TYPES[mime][0]
            with Image.open(BytesIO(data), formats=[expected_format]) as image:
                if image.width * image.height > 16_000_000 or getattr(image, "n_frames", 1) != 1:
                    raise InvalidUpload
                image.verify()
            with Image.open(BytesIO(data), formats=[expected_format]) as image:
                image.load()
    except Exception:
        raise InvalidUpload("The uploaded file is invalid or unsupported") from None


class S3Storage:
    def __init__(self, settings: StorageSettings):
        self.settings = settings
        self.client = storage_client(settings.region)

    def check_configuration(self):
        check_bucket_region(self.settings.region, self.settings.bucket, int(monotonic() // 60))

    def staging_key(self, file_id):
        return f"{self.settings.prefix}/staging/{file_id}"

    def upload(self, key, mime, size):
        return self.client.generate_presigned_post(
            Bucket=self.settings.bucket, Key=key, Fields={"Content-Type": mime},
            Conditions=[{"Content-Type": mime}, ["content-length-range", size, size]],
            ExpiresIn=self.settings.expiry,
        )

    def verify_and_store(self, file):
        size, mime = file["size_bytes"], file["content_type"]
        response = self.client.get_object(Bucket=self.settings.bucket, Key=file["staging_key"])
        with response["Body"] as stream:
            if response["ContentLength"] != size or response["ContentType"] != mime:
                raise InvalidUpload("Uploaded size or content type differs from the request")
            data = stream.read(size + 1)
        if len(data) != size:
            raise InvalidUpload("Upload is incomplete")
        validate_content(data, mime)
        key = f"{self.settings.prefix}/files/{file['file_id']}/{uuid4().hex}"
        self.client.put_object(Bucket=self.settings.bucket, Key=key, Body=data,
                               ContentType=mime, CacheControl="private, no-store")
        return key

    def download(self, file, inline):
        disposition = "inline" if inline else (
            f"attachment; filename=\"{file['file_id']}{file['extension']}\"; "
            f"filename*=UTF-8''{quote(file['original_name'], safe='')}"
        )
        return self.client.generate_presigned_url(
            "get_object", Params={
                "Bucket": self.settings.bucket, "Key": file["object_key"],
                "ResponseContentType": file["content_type"],
                "ResponseContentDisposition": disposition,
                "ResponseCacheControl": "private, no-store",
            }, ExpiresIn=self.settings.expiry,
        )

    def delete(self, key):
        self.client.delete_object(Bucket=self.settings.bucket, Key=key)
