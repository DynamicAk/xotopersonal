# AWS S3 setup for Xoto

S3 is disabled by default. The project owner can configure AWS, Render, and Netlify when ready. Use a dedicated bucket for the deployment environment and synthetic files for initial checks.

## AWS account and bucket

1. Create a general purpose S3 bucket in the chosen region. Enable all four Block Public Access settings and keep Object Ownership set to **Bucket owner enforced**. Use default SSE-S3 encryption and require HTTPS through a bucket policy that denies requests when the aws:SecureTransport condition is false. Keep static website hosting disabled.
2. Create an application IAM role or dedicated IAM principal. Use the AWS credential provider chain. Prefer temporary credentials with a refresh mechanism when one is available. With Render environment credentials, rotate them through Render secrets.
3. Give the application only the following permissions. Substitute the exact dedicated bucket name and the configured prefix. Use a separate maintenance identity for inventory and lifecycle administration.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "s3:GetBucketLocation",
      "Resource": "arn:aws:s3:::YOUR_PRIVATE_BUCKET"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": [
        "arn:aws:s3:::YOUR_PRIVATE_BUCKET/xoto/staging/*",
        "arn:aws:s3:::YOUR_PRIVATE_BUCKET/xoto/files/*"
      ]
    }
  ]
}
```

Use exact frontend origins in S3 CORS. Replace placeholders and include additional approved origins individually. The browser uses POST for direct uploads and GET for display and download.

```json
[
  {
    "AllowedOrigins": ["https://YOUR_FRONTEND_HOST", "http://localhost:3000"],
    "AllowedMethods": ["POST", "GET"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 300
  }
]
```

Keep the bucket private and apply CORS independently to the FastAPI origin allowlist. AWS references for [Block Public Access](https://docs.aws.amazon.com/AmazonS3/latest/userguide/configuring-block-public-access-bucket.html), [Object Ownership](https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html), [CORS](https://docs.aws.amazon.com/AmazonS3/latest/API/API_PutBucketCors.html), and [POST policies](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sigv4-HTTPPOSTConstructPolicy.html).

## Render and Netlify

Set these values on the Render backend. Use the bucket's actual region and store credentials as secrets. Leave credential variables unset when using a different AWS credential provider. AWS_SESSION_TOKEN is required when the supplied access credentials are temporary.

```dotenv
S3_ENABLED=false
AWS_ACCESS_KEY_ID=YOUR_ACCESS_KEY_ID
AWS_SECRET_ACCESS_KEY=YOUR_SECRET_ACCESS_KEY
AWS_SESSION_TOKEN=
AWS_DEFAULT_REGION=ap-south-1
S3_BUCKET_NAME=YOUR_PRIVATE_BUCKET
S3_OBJECT_PREFIX=xoto/
S3_PRESIGNED_EXPIRY_SECONDS=300
S3_MAX_IMAGE_SIZE_MB=5
S3_MAX_DOCUMENT_SIZE_MB=10
```

Keep existing Firebase settings. Include the exact Netlify or custom frontend origin in Render's ALLOWED_ORIGINS. Set Netlify's existing NEXT_PUBLIC_API_URL to the backend HTTPS origin. Netlify needs no AWS environment variables. Deploy the backend and matching frontend before enabling the feature.

## Retention and production document safety

- Add an S3 lifecycle rule that expires objects under xoto/staging/ after one day. Use the actual configured prefix. A POST permission can replay until expiry, and an already-started upload can outlive its signature. Staging keys are never issued for downloads.
- Run periodic reconciliation under a separate maintenance identity. Retry records in deleting state. Remove expired pending and failed metadata after the S3 staging lifecycle and your audit retention period. Compare inventory under xoto/files/ to Firestore and remove unreferenced objects after a grace period, including objects written before a failed Firestore publish. Recheck references immediately before deleting and allow for uploads and review submissions in progress. Retire old profile photos that no longer match photo_file_id and abandoned, uploaded documents that were never attached. Keep application documents according to your retention policy.
- If bucket versioning is enabled, define retention for noncurrent versions and expired delete markers. An API delete first revokes access in Firestore and then deletes the live S3 object. Copies already downloaded remain with their recipients.
- Before accepting real verification documents, integrate malware scanning with fail-closed release. Scan the exact bytes and make them downloadable only after a clean result. Content validation and attachment delivery are already implemented. Malware scanning, automated reconciliation, and historical Firebase Storage migration are pending.

## Local testing and enablement

1. For local testing, use the demo Firebase emulator variables from [the backend README](backend/README.md) and leave S3_ENABLED=false. Run `uv run --locked python -m unittest discover -s tests` in backend, the existing emulator suite documented there, and `npm test`, `npm run typecheck`, and `npm run build` in frontend. Storage tests use mocked AWS calls.
2. After configuring a private test bucket, IAM, CORS and lifecycle, set Render's S3_ENABLED=true and restart or redeploy the backend. Use synthetic content while validating the production scanning integration.
3. Sign in and confirm GET /storage/status succeeds. Upload, replace, and delete one profile photo for each account type. Check that another signed-in account can see only photos allowed by the directory and that another ordinary account cannot access a client photo.
4. Attach each document type to a test application and review as an admin. Verify that a second applicant cannot obtain a document URL, the admin can download an attached document, and deleting a submitted attachment returns 409.
5. Check that an unsigned S3 object URL is denied, a signed download expires, a fresh download succeeds, and a signed POST can write only the staging key. Check that an upload with mismatched content never becomes downloadable.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| API 503 on storage status | Verify S3_ENABLED, the bucket name, AWS credentials, AWS_DEFAULT_REGION, and s3:GetBucketLocation. A successful bucket configuration check is cached for up to one minute. |
| Browser upload fails before completion | Compare the browser origin with S3 CORS, check that the request sends each returned field unchanged with the file last, and request new permissions if the signature expired. |
| S3 AccessDenied or signature error | Check IAM prefix, bucket region, clock time, and the session token for temporary credentials. Browser uploads use the returned URL unchanged. |
| Completion returns 422 | Check that the uploaded content, MIME, extension, and byte count agree. Export a fresh file if it is malformed. |
| Completion returns 409 | Wait for the direct upload to finish or request new upload permission if the prior request expired. |
| Document returns 404 | Confirm it completed and was submitted with the application. Confirm the reviewer signed in to an active Firebase admin account. |
