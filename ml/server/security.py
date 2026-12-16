"""Tokens, pairing codes, signed short-lived download URLs and a small rate limiter."""
import hashlib
import hmac
import os
import secrets
import threading
import time
from collections import defaultdict, deque

_SIGNING_KEY = (os.environ.get("ML_SIGNING_SECRET") or secrets.token_hex(32)).encode()
DOWNLOAD_TTL = int(os.environ.get("ML_DOWNLOAD_TTL", "120"))
PAIR_CODE_TTL = 600


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_pair_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def sign(*parts) -> str:
    msg = "|".join(str(p) for p in parts).encode()
    return hmac.new(_SIGNING_KEY, msg, hashlib.sha256).hexdigest()


def check_sig(sig: str, *parts) -> bool:
    return hmac.compare_digest(sign(*parts), sig or "")


class RateLimiter:
    """Sliding window: at most n events per window seconds per key."""
    def __init__(self, n: int, window: float):
        self.n, self.window = n, window
        self.events = defaultdict(deque)
        self.lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        with self.lock:
            q = self.events[key]
            while q and now - q[0] > self.window:
                q.popleft()
            if len(q) >= self.n:
                return False
            q.append(now)
            return True
