import os
import unittest
from datetime import datetime, timedelta, timezone
from io import BytesIO
from unittest.mock import MagicMock, patch
from uuid import uuid4

from botocore.exceptions import ClientError, NoCredentialsError
from botocore.response import StreamingBody
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfWriter

from config import StorageSettings
from routes import storage
from services.s3_storage import InvalidUpload, S3Storage

OWNER = {"uid": "owner", "role": "user"}
SETTINGS = StorageSettings("test-bucket", "ap-south-1", "xoto", 300, 5 * 1024**2, 10 * 1024**2)


def png_bytes():
    output = BytesIO()
    Image.new("RGB", (2, 2), "blue").save(output, format="PNG")
    return output.getvalue()


class StorageApiTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(storage.router)
        self.client = TestClient(app)
        self.overrides = app.dependency_overrides
        self.overrides[storage.current_user] = lambda: OWNER
        self.file_id = uuid4().hex
        self.service = MagicMock(spec=S3Storage)
        self.service.settings = SETTINGS
        self.service.staging_key.return_value = f"xoto/staging/{self.file_id}"
        self.file = {
            "file_id": self.file_id, "owner_uid": "owner", "status": "uploaded",
            "purpose": "verification", "object_key": "xoto/files/object", "bucket": SETTINGS.bucket,
            "staging_key": "xoto/staging/object",
            "upload_expires_at": datetime.now(timezone.utc) + timedelta(minutes=5),
            "original_name": "registration.pdf",
        }
        files = self.enterContext(patch.object(storage, "files"))
        self.ref = files.document.return_value
        self.ref.get.return_value.to_dict.side_effect = lambda: dict(self.file)
        self.users = self.enterContext(patch.object(storage, "users"))
        self.profiles = self.enterContext(patch.object(storage, "profiles"))
        self.profile = self.profiles.document.return_value
        self.profile.get.return_value.to_dict.return_value = {}
        self.db = self.enterContext(patch.object(storage, "db"))
        self.tx = self.db.transaction.return_value
        self.enterContext(patch.object(storage.firestore, "transactional", lambda function: function))
        self.url = f"/storage/{self.file_id}"

    def enable(self):
        self.overrides[storage.get_storage] = lambda: self.service

    def test_authentication_required_for_all_endpoints(self):
        self.overrides.pop(storage.current_user)
        with patch.object(storage, "S3Storage") as service:
            for method, path in [
                ("GET", "/storage/status"), ("POST", "/storage/upload-url"),
                ("POST", self.url + "/complete"), ("GET", self.url + "/download-url"), ("DELETE", self.url),
            ]:
                with self.subTest(method=method, path=path):
                    self.assertEqual(self.client.request(method, path).status_code, 401)
            service.assert_not_called()

    def test_disabled_missing_bucket_and_missing_credentials(self):
        with patch.dict(os.environ, {"S3_ENABLED": "false"}), patch.object(storage, "S3Storage") as service:
            response = self.client.get("/storage/status")
            self.assertEqual(response.status_code, 503)
            self.assertIn("disabled", response.json()["detail"])
            service.assert_not_called()
        with patch.dict(os.environ, {"S3_ENABLED": "true", "S3_BUCKET_NAME": ""}):
            self.assertEqual(self.client.get("/storage/status").status_code, 503)
        with patch.dict(os.environ, {"S3_ENABLED": "true", "S3_BUCKET_NAME": "test-bucket"}):
            with patch.object(storage, "S3Storage", side_effect=NoCredentialsError):
                self.assertEqual(self.client.get("/storage/status").status_code, 503)

    def upload(self, **changes):
        return self.client.post("/storage/upload-url", json={
            "original_name": "photo.png", "content_type": "image/png",
            "size_bytes": 100, "purpose": "client_profile", **changes,
        })

    def test_upload_validates_declared_fields_and_creates_pending_metadata(self):
        self.enable()
        self.service.upload.return_value = {"url": "https://example.invalid", "fields": {"key": "staging"}}
        for change in [
            {"content_type": "image/svg+xml"}, {"original_name": "photo.jpg"},
            {"original_name": "../photo.png"}, {"size_bytes": SETTINGS.image_limit + 1},
            {"size_bytes": True}, {"object_key": "foreign"}, {"owner_uid": "foreign"},
            {"purpose": "certificate", "size_bytes": SETTINGS.document_limit + 1},
        ]:
            self.assertEqual(self.upload(**change).status_code, 422)
        self.assertEqual(self.upload(purpose="therapist_profile").status_code, 403)
        self.service.upload.assert_not_called()
        self.assertEqual(self.upload().status_code, 201)
        self.service.upload.assert_called_once_with(self.service.staging_key.return_value, "image/png", 100)
        metadata = self.ref.create.call_args.args[0]
        self.assertEqual((metadata["owner_uid"], metadata["status"], metadata["object_key"]), ("owner", "pending", None))
        self.assertIs(metadata["created_at"], storage.timestamp)

    def test_complete_replaces_profile_reference_and_is_idempotent(self):
        self.enable()
        self.file.update(purpose="client_profile", status="pending")
        self.service.verify_and_store.return_value = "xoto/files/new"
        self.users.document.return_value.get.return_value.to_dict.return_value = {"photo_file_id": "previous"}
        response = self.client.post(self.url + "/complete")
        self.assertEqual(response.status_code, 200)
        references, metadata = [call.args[1] for call in self.tx.update.call_args_list]
        self.assertEqual(references["photo_file_id"], self.file_id)
        self.assertEqual((metadata["status"], metadata["object_key"]), ("uploaded", "xoto/files/new"))
        self.file["status"] = "uploaded"
        self.assertEqual(self.client.post(self.url + "/complete").status_code, 200)
        self.service.verify_and_store.assert_called_once()

    def test_invalid_upload_stays_private_and_aws_error_can_be_retried(self):
        self.enable()
        self.file["status"] = "pending"
        self.service.verify_and_store.side_effect = ClientError({"Error": {"Code": "SlowDown"}}, "GetObject")
        self.assertEqual(self.client.post(self.url + "/complete").status_code, 503)
        self.tx.update.assert_not_called()
        self.service.verify_and_store.side_effect = InvalidUpload("Invalid image")
        self.assertEqual(self.client.post(self.url + "/complete").status_code, 422)
        self.assertEqual(self.tx.update.call_args.args[1]["status"], "failed")
        self.assertEqual(self.client.get(self.url + "/download-url").status_code, 404)
        self.service.download.assert_not_called()

    def test_file_owner_and_only_application_admin_can_download_document(self):
        self.enable()
        self.service.download.return_value = "https://example.invalid"
        self.overrides[storage.current_user] = lambda: {"uid": "other", "role": "user"}
        self.assertEqual(self.client.get(self.url + "/download-url").status_code, 404)
        self.assertEqual(self.client.post(self.url + "/complete").status_code, 404)
        self.assertEqual(self.client.delete(self.url).status_code, 404)
        self.overrides[storage.current_user] = lambda: {"uid": "admin", "role": "admin"}
        self.assertEqual(self.client.get(self.url + "/download-url").status_code, 404)
        self.profile.get.return_value.to_dict.return_value = {"verification_file_ids": [self.file_id]}
        self.assertEqual(self.client.get(self.url + "/download-url").status_code, 200)
        self.service.download.assert_called_once_with(self.file, inline=False)
        self.assertEqual(self.client.delete(self.url).status_code, 404)
        self.overrides[storage.current_user] = lambda: OWNER
        self.assertEqual(self.client.delete(self.url).status_code, 409)

    def test_delete_retries_and_preserves_newer_profile_photo(self):
        self.enable()
        self.file["purpose"] = "client_profile"
        self.users.document.return_value.get.return_value.to_dict.return_value = {"photo_file_id": "newer"}
        self.service.delete.side_effect = ClientError({"Error": {"Code": "SlowDown"}}, "DeleteObject")
        self.assertEqual(self.client.delete(self.url).status_code, 503)
        self.assertEqual(self.tx.update.call_args.args[1]["status"], "deleting")
        self.file["status"] = "deleting"
        self.service.delete.side_effect = None
        self.assertEqual(self.client.delete(self.url).status_code, 204)
        self.ref.update.assert_called_once()
        self.assertEqual(self.ref.update.call_args.args[0]["status"], "deleted")
        self.assertEqual(self.tx.update.call_count, 1)

    def test_only_current_approved_professional_photo_is_directory_visible(self):
        self.enable()
        self.overrides[storage.current_user] = lambda: {"uid": "other", "role": "user"}
        self.file["purpose"] = "companion_profile"
        self.profile.get.return_value.to_dict.return_value = {"photo_file_id": self.file_id}
        with patch.object(storage, "directory_profile", return_value=None) as directory:
            self.assertEqual(self.client.get(self.url + "/download-url").status_code, 404)
            directory.return_value = {"professional_id": "owner"}
            self.assertEqual(self.client.get(self.url + "/download-url").status_code, 200)
            self.service.download.assert_called_once_with(self.file, inline=True)


class S3ServiceTests(unittest.TestCase):
    def setUp(self):
        self.client = self.enterContext(patch("services.s3_storage.storage_client")).return_value
        self.service = S3Storage(SETTINGS)

    def prepare_object(self, data, mime="image/png", size=None):
        self.client.get_object.return_value = {
            "ContentType": mime, "ContentLength": len(data) if size is None else size,
            "Body": StreamingBody(BytesIO(data), len(data)),
        }
        return {"file_id": "file", "staging_key": "xoto/staging/file", "original_name": "certificate.pdf",
                "size_bytes": len(data), "content_type": mime}

    def test_presigned_post_pins_mime_and_exact_size(self):
        self.service.upload("xoto/staging/file", "image/png", 123)
        self.client.generate_presigned_post.assert_called_once_with(
            Bucket="test-bucket", Key="xoto/staging/file",
            Fields={"Content-Type": "image/png"}, ExpiresIn=300,
            Conditions=[{"Content-Type": "image/png"}, ["content-length-range", 123, 123]],
        )

    def test_verified_bytes_are_written_to_distinct_server_only_key(self):
        data = png_bytes()
        file = self.prepare_object(data)
        key = self.service.verify_and_store(file)
        self.assertTrue(key.startswith("xoto/files/file/"))
        self.client.put_object.assert_called_once_with(
            Bucket=SETTINGS.bucket, Key=key, Body=data, ContentType="image/png", CacheControl="private, no-store",
        )

    def test_rejects_bad_bytes_and_metadata(self):
        file = self.prepare_object(b"<svg/>")
        with self.assertRaises(InvalidUpload):
            self.service.verify_and_store(file)
        file = self.prepare_object(png_bytes(), size=1)
        with self.assertRaises(InvalidUpload):
            self.service.verify_and_store(file)
        self.client.put_object.assert_not_called()

    def test_pdf_verification_and_attachment_delivery(self):
        writer = PdfWriter()
        writer.add_blank_page(width=72, height=72)
        output = BytesIO()
        writer.write(output)
        file = self.prepare_object(output.getvalue(), mime="application/pdf")
        file["object_key"] = self.service.verify_and_store(file)
        file["extension"] = ".pdf"
        self.service.download(file, inline=False)
        args = self.client.generate_presigned_url.call_args.kwargs
        self.assertEqual(args["ExpiresIn"], 300)
        self.assertEqual(args["Params"]["ResponseContentDisposition"],
                         'attachment; filename="file.pdf"; filename*=UTF-8\'\'certificate.pdf')


if __name__ == "__main__":
    unittest.main()
