"""CSV validation and feature encoding for the train-and-load pipeline.

Rules: a header row, at least 20 data rows, every column numeric or
categorical, and a target column picked by the learner. NumPy + csv only.
"""
import csv
import io
import math

import numpy as np

MIN_ROWS = 20
MAX_ROWS = 50_000
MAX_COLS = 50
MAX_CATEGORIES = 50       # an input column with more distinct strings is rejected (likely an ID/free text)
CLASS_INT_MAX_UNIQUE = 10  # a numeric target with <= 10 distinct integer values is treated as classes


class CSVError(ValueError):
    pass


def _num(s: str):
    try:
        v = float(s)
    except ValueError:
        return None
    return v if math.isfinite(v) else None


def read_csv(text: str):
    if not text or not text.strip():
        raise CSVError("The file is empty.")
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    rows = [r for r in csv.reader(io.StringIO(text), dialect) if any(c.strip() for c in r)]
    header = [h.strip() for h in rows[0]]
    if not header or any(not h for h in header):
        raise CSVError("The first row must be a header with a name for every column.")
    if all(_num(h) is not None for h in header):
        raise CSVError("The first row looks like data, not a header. Add column names.")
    if len(set(header)) != len(header):
        raise CSVError("Column names must be unique.")
    if len(header) < 2:
        raise CSVError("Need at least 2 columns (inputs + a target).")
    if len(header) > MAX_COLS:
        raise CSVError(f"Too many columns (max {MAX_COLS}).")
    data = rows[1:]
    if len(data) < MIN_ROWS:
        raise CSVError(f"Need at least {MIN_ROWS} data rows, found {len(data)}.")
    if len(data) > MAX_ROWS:
        raise CSVError(f"Too many rows (max {MAX_ROWS}).")
    for i, r in enumerate(data, start=2):
        if len(r) != len(header):
            raise CSVError(f"Row {i} has {len(r)} values, the header has {len(header)}.")
    cols = {h: [r[j].strip() for r in data] for j, h in enumerate(header)}
    return header, cols


def infer_columns(header, cols):
    info = []
    for h in header:
        vals = cols[h]
        missing = sum(1 for v in vals if v == "")
        present = [v for v in vals if v != ""]
        nums = [_num(v) for v in present]
        if present and all(n is not None for n in nums):
            kind = "numeric"
            uniq = sorted(set(nums))
        else:
            kind = "categorical"
            uniq = sorted(set(present))
        info.append({"name": h, "type": kind, "unique": len(uniq), "missing": missing,
                     "examples": present[:3]})
    return info


def inspect(text: str) -> dict:
    header, cols = read_csv(text)
    return {"rows": len(cols[header[0]]), "columns": infer_columns(header, cols)}


def build_dataset(text: str, target: str):
    """-> X (float32), y, encoding dict (goes into meta.json), sample_input dict."""
    header, cols = read_csv(text)
    if target not in header:
        raise CSVError(f"Target column '{target}' is not in the header.")
    info = {c["name"]: c for c in infer_columns(header, cols)}
    inputs = [h for h in header if h != target]

    # target
    tv = cols[target]
    if any(v == "" for v in tv):
        raise CSVError("The target column has empty cells. Fill or remove those rows.")
    tnum = [_num(v) for v in tv]
    is_num = all(n is not None for n in tnum)
    if is_num and len(set(tnum)) <= CLASS_INT_MAX_UNIQUE and all(float(n).is_integer() for n in tnum):
        task, labels = "classification", [str(int(n)) for n in sorted(set(tnum))]
        y = np.array([labels.index(str(int(n))) for n in tnum], np.int64)
    elif is_num:
        task, labels = "regression", None
        arr = np.array(tnum, np.float64)
        y_mean, y_std = float(arr.mean()), float(arr.std() or 1.0)
        y = ((arr - y_mean) / y_std).astype(np.float32)
    else:
        labels = sorted(set(tv))
        if len(labels) < 2:
            raise CSVError("The target column needs at least 2 different values.")
        if len(labels) > MAX_CATEGORIES:
            raise CSVError(f"The target has {len(labels)} classes (max {MAX_CATEGORIES}).")
        task = "classification"
        y = np.array([labels.index(v) for v in tv], np.int64)
    if task == "classification" and len(labels) < 2:
        raise CSVError("The target column needs at least 2 different values.")

    # inputs: numeric -> standardised (missing -> mean); categorical -> one-hot (missing -> all zeros)
    enc_inputs, feats, feature_names = [], [], []
    for h in inputs:
        if info[h]["type"] == "numeric":
            vals = [_num(v) if v != "" else None for v in cols[h]]
            present = np.array([v for v in vals if v is not None], np.float64)
            if present.size == 0:
                raise CSVError(f"Column '{h}' is empty.")
            mean, std = float(present.mean()), float(present.std() or 1.0)
            feats.append(np.array([((v if v is not None else mean) - mean) / std for v in vals], np.float32)[:, None])
            enc_inputs.append({"name": h, "type": "numeric", "mean": mean, "std": std})
            feature_names.append(h)
        else:
            cats = sorted(set(v for v in cols[h] if v != ""))
            if len(cats) > MAX_CATEGORIES:
                raise CSVError(f"Column '{h}' has {len(cats)} different text values (max {MAX_CATEGORIES}). "
                               "Remove ID or free-text columns.")
            oh = np.zeros((len(cols[h]), len(cats)), np.float32)
            for i, v in enumerate(cols[h]):
                if v in cats:
                    oh[i, cats.index(v)] = 1.0
            feats.append(oh)
            enc_inputs.append({"name": h, "type": "categorical", "categories": cats})
            feature_names += [f"{h}={c}" for c in cats]
    X = np.concatenate(feats, axis=1).astype(np.float32)
    encoding = {"input_order": inputs, "inputs": enc_inputs, "feature_order": feature_names,
                "n_features": int(X.shape[1]), "target": target, "task": task, "labels": labels}
    if task == "regression":
        encoding["target_scaling"] = {"mean": y_mean, "std": y_std}
    sample = {h: cols[h][0] for h in inputs}
    return X, y, encoding, sample


def encode_row(encoding: dict, row: dict) -> np.ndarray:
    """Same encoding as build_dataset, for one raw row (dict of strings/numbers). Mirrored on the Pi."""
    out = []
    for spec in encoding["inputs"]:
        v = row.get(spec["name"], "")
        v = "" if v is None else str(v).strip()
        if spec["type"] == "numeric":
            n = _num(v) if v != "" else None
            out.append(((n if n is not None else spec["mean"]) - spec["mean"]) / spec["std"])
        else:
            out += [1.0 if v == c else 0.0 for c in spec["categories"]]
    return np.array([out], np.float32)
