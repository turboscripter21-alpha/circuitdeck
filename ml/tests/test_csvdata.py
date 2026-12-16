import numpy as np
import pytest

from ml.server.csvdata import CSVError, build_dataset, encode_row, inspect
from ml.tests.conftest import csv_classification, csv_regression


def test_inspect_types():
    info = inspect(csv_classification())
    assert info["rows"] == 60
    types = {c["name"]: c["type"] for c in info["columns"]}
    assert types == {"temp": "numeric", "humidity": "numeric", "room": "categorical", "fan": "categorical"}


@pytest.mark.parametrize("text,msg", [
    ("", "empty"),
    ("1,2,3\n" * 30, "header"),
    ("a,b\n" + "1,2\n" * 5, "at least 20"),
    ("a,b\n" + "1,2\n" * 20 + "1\n", "has 1 values"),
    ("a,a\n" + "1,2\n" * 25, "unique"),
])
def test_validation_errors(text, msg):
    with pytest.raises(CSVError, match=msg):
        inspect(text)


def test_target_must_exist_and_ids_rejected():
    with pytest.raises(CSVError, match="not in the header"):
        build_dataset(csv_classification(), "nope")
    rows = "id,x,y\n" + "".join(f"user{i},{i},{i % 2}\n" for i in range(60))
    with pytest.raises(CSVError, match="different text values"):
        build_dataset(rows, "y")


def test_encoding_matches_rows():
    X, y, enc, sample = build_dataset(csv_classification(), "fan")
    assert enc["task"] == "classification" and enc["labels"] == ["off", "on"]
    assert X.shape == (60, 2 + 3) and enc["feature_order"][2:] == ["room=A", "room=B", "room=C"]
    assert np.allclose(encode_row(enc, sample), X[:1])
    X2, y2, enc2, _ = build_dataset(csv_regression(), "price")
    assert enc2["task"] == "regression" and "target_scaling" in enc2
    # numeric target with few integer values -> classes
    rows = "a,b\n" + "".join(f"{i},{i % 3}\n" for i in range(30))
    assert build_dataset(rows, "b")[2]["labels"] == ["0", "1", "2"]
