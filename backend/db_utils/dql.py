"""Server-side Firestore reads. Call only after authorization."""

from firebase import db
from firestore_reads import read_document, read_stream
from google.cloud.firestore_v1.base_query import FieldFilter


def get_document(collection, document_id):
    """Return document data, or None if the document is missing."""
    snapshot = read_document(db.collection(collection).document(document_id))
    return snapshot.to_dict() if snapshot.exists else None


def query_documents(collection, *, filters=(), order_by="__name__",
                    descending=False, limit=20, start_after_id=None):
    """Return a bounded list of {id, data} records and a pagination cursor.

    Filters are (field, operator, value) triples. Composite indexes may
    be necessary. A cursor must refer to an existing document.
    """
    if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 100:
        raise ValueError("limit must be an integer from 1 to 100")
    ref = db.collection(collection)
    query = ref
    for field, operator, value in filters:
        query = query.where(filter=FieldFilter(field, operator, value))
    query = query.order_by(order_by, direction="DESCENDING" if descending else "ASCENDING")
    if start_after_id is not None:
        cursor = read_document(ref.document(start_after_id))
        if not cursor.exists:
            raise ValueError("Invalid cursor")
        query = query.start_after(cursor)
    docs = list(read_stream(query.limit(limit + 1)))
    return {
        "items": [{"id": doc.id, "data": doc.to_dict()} for doc in docs[:limit]],
        "next_cursor": docs[limit - 1].id if len(docs) > limit else None,
    }
