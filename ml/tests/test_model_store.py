import hashlib
import os
import shutil

import pytest

from ml.pi.model_store import InstallError, ModelStore
from ml.server.trainer import train_from_csv
from ml.tests.conftest import csv_classification


@pytest.fixture(scope="module", params=["numpy", "keras"])
def trained(request):
    if request.param == "keras":
        pytest.importorskip("tensorflow")
    os.environ["ML_TRAINER"] = request.param
    try:
        out = train_from_csv(csv_classification(), "fan")
    finally:
        os.environ.pop("ML_TRAINER", None)
    assert out[1]["trainer"] == request.param
    return out


def file_fetch(src):
    return lambda url, dest: shutil.copy(src, dest)


def test_install_verify_swap_and_keep_previous(tmp_path, trained):
    tflite, meta = trained
    assert meta["metrics"]["accuracy"] >= 0.75
    good = tmp_path / "good.tflite"
    good.write_bytes(tflite)
    store = ModelStore(str(tmp_path / "models"))
    stages = []
    test = store.install(1, "x", meta["sha256"], meta, lambda s, d=None: stages.append(s), fetch=file_fetch(good))
    assert stages == ["downloading", "verifying", "loading"]
    assert test["label"] in ("on", "off") and store.current_version() == 1
    assert os.path.islink(store.current_link)

    # 1) wrong sha256 -> refused, v1 stays current and loaded, no leftovers
    with pytest.raises(InstallError, match="sha256"):
        store.install(2, "x", "0" * 64, meta, fetch=file_fetch(good))
    assert store.current_version() == 1 and store.version == 1
    assert sorted(os.listdir(store.versions)) == ["v1"]

    # 2) right sha256 but not a model -> fails at loading, v1 stays
    bad = tmp_path / "bad.tflite"
    bad.write_bytes(b"not a tflite model")
    with pytest.raises(Exception):
        store.install(2, "x", hashlib.sha256(b"not a tflite model").hexdigest(), meta, fetch=file_fetch(bad))
    assert store.current_version() == 1 and sorted(os.listdir(store.versions)) == ["v1"]
    assert store.model.predict(meta["sample_input"])["label"] in ("on", "off")

    # 3) a good v2 swaps; a fresh store (helper restart) loads v2 from 'current'
    store.install(2, "x", meta["sha256"], meta, fetch=file_fetch(good))
    assert store.current_version() == 2
    again = ModelStore(str(tmp_path / "models"))
    assert again.load_current() == 2
