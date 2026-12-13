"""Server-side Firestore writes. Call only after authorization and validation."""

from firebase import db
from firebase_admin import firestore


def insert_document(collection, document_id, data):
    """Create a new document; raises AlreadyExists if the ID is taken."""
    return db.collection(collection).document(document_id).create(data)


def update_document(collection, document_id, changes):
    """Update an existing document; raises NotFound if missing."""
    return db.collection(collection).document(document_id).update(changes)


def upsert_document(collection, document_id, data):
    """Create or merge a document without replacing unspecified fields."""
    return db.collection(collection).document(document_id).set(data, merge=True)


def delete_document(collection, document_id):
    """Delete one document; does not recursively delete subcollections."""
    return db.collection(collection).document(document_id).delete()


def new_batch():
    """Return a write batch; caller must commit it."""
    return db.batch()


def new_transaction():
    """Return a transaction for use with firestore.transactional."""
    return db.transaction()


SERVER_TIMESTAMP = firestore.SERVER_TIMESTAMP
