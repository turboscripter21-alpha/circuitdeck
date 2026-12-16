import os
import socket
import sys
import tempfile
import threading
import time

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def serve(app, port):
    import uvicorn
    srv = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    th = threading.Thread(target=srv.run, daemon=True)
    th.start()
    for _ in range(200):
        if srv.started:
            return srv
        time.sleep(0.05)
    raise RuntimeError("server did not start")


def csv_classification(n=60):
    rows = ["temp,humidity,room,fan"]
    for i in range(n):
        t = 15 + (i * 7) % 20
        h = 30 + (i * 13) % 50
        room = "ABC"[i % 3]
        rows.append(f"{t},{h},{room},{'on' if t > 25 else 'off'}")
    return "\n".join(rows) + "\n"


def csv_regression(n=40):
    rows = ["x,size,price"]
    for i in range(n):
        rows.append(f"{i},{'big' if i % 2 else 'small'},{2 * i + (5 if i % 2 else 0) + 3}")
    return "\n".join(rows) + "\n"


@pytest.fixture(scope="session")
def tmp_root():
    with tempfile.TemporaryDirectory(prefix="circuitsim-ml-test-") as d:
        yield d
