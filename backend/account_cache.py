import os
from collections import OrderedDict
from threading import RLock
from time import monotonic


def ttl_setting(name, default):
    return max(0, min(300, int(os.getenv(name, str(default)))))


class AccountCache:
    """Cache projected data only. Striped locks coalesce same-UID misses."""

    def __init__(self, ttl, capacity=2048):
        self.ttl = ttl
        self.capacity = capacity
        self.entries = OrderedDict()
        self.lock = RLock()
        self.stripes = tuple(RLock() for _ in range(64))

    def invalidate(self, uid):
        with self.stripes[hash(uid) % len(self.stripes)], self.lock:
            self.entries.pop(uid, None)

    def get_many(self, uids, load):
        from contextlib import ExitStack

        uids = list(dict.fromkeys(uids))
        with ExitStack() as locks:
            for stripe in sorted({hash(uid) % len(self.stripes) for uid in uids}):
                locks.enter_context(self.stripes[stripe])
            now = monotonic()
            result = {}
            with self.lock:
                for uid in uids:
                    entry = self.entries.get(uid)
                    if entry and entry[0] > now:
                        self.entries.move_to_end(uid)
                        result[uid] = entry[1]
                    elif entry:
                        del self.entries[uid]
            missing = [uid for uid in uids if uid not in result]
            if missing:
                loaded = load(missing)
                result.update(loaded)
                expiry = now + self.ttl
                with self.lock:
                    for uid, value in loaded.items():
                        if value is not None:
                            self.entries[uid] = (expiry, value)
                    while len(self.entries) > self.capacity:
                        self.entries.popitem(last=False)
            return result


auth_accounts = AccountCache(ttl_setting("AUTH_ACCOUNT_CACHE_TTL_SECONDS", 60))
directory_accounts = AccountCache(ttl_setting("DIRECTORY_ACCOUNT_CACHE_TTL_SECONDS", 60))


def invalidate_account(uid):
    auth_accounts.invalidate(uid)
    directory_accounts.invalidate(uid)
