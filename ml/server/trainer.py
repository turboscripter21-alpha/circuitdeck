"""Train a small dense network from a CSV and export model.tflite + meta.json fields.

Two backends, same architecture (Dense-ReLU, Dense-ReLU, Dense [+softmax]) and same meta.json:
  * "numpy" (default when TensorFlow is not installed, e.g. the free 512 MB Render instance):
    our own NumPy MLP with Adam + our own TFLite writer (tflite_writer.py).
  * "keras" (when TensorFlow is installed, or ML_TRAINER=keras): tf.keras + TFLiteConverter.
Either way the .tflite is checked against the trained model with the LiteRT interpreter before it is stored.
"""
import hashlib
import os
import time

import numpy as np

from .csvdata import build_dataset, encode_row

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")


def backend_name() -> str:
    want = os.environ.get("ML_TRAINER", "auto")
    if want in ("numpy", "keras"):
        return want
    try:
        import tensorflow  # noqa: F401
        return "keras"
    except ImportError:
        return "numpy"


def _interpreter(content: bytes):
    try:
        from ai_edge_litert.interpreter import Interpreter
    except ImportError:
        import tensorflow as tf
        Interpreter = tf.lite.Interpreter
    it = Interpreter(model_content=content)
    it.allocate_tensors()
    return it


def _run_tflite(content: bytes, x: np.ndarray) -> np.ndarray:
    it = _interpreter(content)
    it.set_tensor(it.get_input_details()[0]["index"], x.astype(np.float32))
    it.invoke()
    return it.get_tensor(it.get_output_details()[0]["index"])


# ---------------- NumPy backend ----------------
class NumpyMLP:
    def __init__(self, sizes, classification: bool, seed: int = 0):
        rng = np.random.default_rng(seed)
        self.W = [rng.standard_normal((a, b)).astype(np.float32) * np.sqrt(2.0 / a) for a, b in zip(sizes[:-1], sizes[1:])]
        self.b = [np.zeros(b, np.float32) for b in sizes[1:]]
        self.classification = classification

    def forward(self, x, keep=False):
        acts = [x]
        h = x
        for i, (W, b) in enumerate(zip(self.W, self.b)):
            h = h @ W + b
            if i < len(self.W) - 1:
                h = np.maximum(h, 0)
            acts.append(h)
        if self.classification:
            z = h - h.max(1, keepdims=True)
            e = np.exp(z)
            h = e / e.sum(1, keepdims=True)
        return (h, acts) if keep else h

    def loss(self, x, y):
        p = self.forward(x)
        if self.classification:
            return float(-np.log(p[np.arange(len(y)), y] + 1e-9).mean())
        return float(((p[:, 0] - y) ** 2).mean())

    def grads(self, x, y):
        p, acts = self.forward(x, keep=True)
        n = len(x)
        if self.classification:
            d = p.copy()
            d[np.arange(n), y] -= 1
            d /= n
        else:
            d = (2.0 / n) * (p - y[:, None])
        gW, gb = [None] * len(self.W), [None] * len(self.W)
        for i in reversed(range(len(self.W))):
            gW[i] = acts[i].T @ d
            gb[i] = d.sum(0)
            if i > 0:
                d = (d @ self.W[i].T) * (acts[i] > 0)
        return gW, gb


def _train_numpy(X, y, tr, val, sizes, classification, epochs, seed):
    net = NumpyMLP(sizes, classification, seed)
    params = net.W + net.b
    m = [np.zeros_like(p) for p in params]
    v = [np.zeros_like(p) for p in params]
    lr, b1, b2, eps, step = 0.01, 0.9, 0.999, 1e-7, 0
    rng = np.random.default_rng(seed)
    best, best_params, patience = np.inf, None, 0
    bs = min(32, len(tr))
    for _ in range(epochs):
        order = rng.permutation(tr)
        for s in range(0, len(order), bs):
            idx = order[s:s + bs]
            gW, gb = net.grads(X[idx], y[idx])
            step += 1
            for k, (p, g) in enumerate(zip(params, gW + gb)):
                m[k] = b1 * m[k] + (1 - b1) * g
                v[k] = b2 * v[k] + (1 - b2) * g * g
                p -= lr * (m[k] / (1 - b1 ** step)) / (np.sqrt(v[k] / (1 - b2 ** step)) + eps)
        vl = net.loss(X[val], y[val])
        if vl < best - 1e-6:
            best, best_params, patience = vl, [p.copy() for p in params], 0
        else:
            patience += 1
            if patience >= 15:
                break
    for p, bp in zip(params, best_params):
        p[...] = bp
    return net


# ---------------- shared ----------------
def train_from_csv(text: str, target: str, epochs: int = 80, seed: int = 0) -> tuple[bytes, dict]:
    X, y, enc, sample = build_dataset(text, target)
    rng = np.random.default_rng(seed)
    idx = rng.permutation(len(X))
    n_val = max(4, int(round(len(X) * 0.2)))
    val, tr = idx[:n_val], idx[n_val:]
    n_in = X.shape[1]
    classification = enc["task"] == "classification"
    n_out = len(enc["labels"]) if classification else 1
    hidden = int(min(64, max(8, n_in * 4)))
    sizes = [n_in, hidden, max(4, hidden // 2), n_out]
    backend = backend_name()
    t0 = time.time()

    if backend == "numpy":
        from .tflite_writer import mlp_to_tflite
        net = _train_numpy(X, y, tr, val, sizes, classification, epochs, seed)
        predict = net.forward
        tflite = mlp_to_tflite(net.W, net.b, softmax=classification)
    else:
        import tensorflow as tf
        tf.keras.utils.set_random_seed(seed)
        inp = tf.keras.Input(shape=(n_in,), name="features")
        h = tf.keras.layers.Dense(sizes[1], activation="relu")(inp)
        h = tf.keras.layers.Dense(sizes[2], activation="relu")(h)
        out = tf.keras.layers.Dense(n_out, activation="softmax" if classification else None, name="output")(h)
        model = tf.keras.Model(inp, out)
        model.compile(optimizer=tf.keras.optimizers.Adam(0.01),
                      loss="sparse_categorical_crossentropy" if classification else "mse")
        model.fit(X[tr], y[tr], validation_data=(X[val], y[val]), epochs=epochs, batch_size=min(32, len(tr)),
                  verbose=0, callbacks=[tf.keras.callbacks.EarlyStopping(patience=15, restore_best_weights=True)])
        predict = lambda a: model.predict(a, verbose=0)
        tflite = tf.lite.TFLiteConverter.from_keras_model(model).convert()

    pv, ptr = predict(X[val]), predict(X[tr])
    if classification:
        metrics = {"accuracy": float((pv.argmax(1) == y[val]).mean()), "train_accuracy": float((ptr.argmax(1) == y[tr]).mean())}
    else:
        s = enc["target_scaling"]
        p, t = pv[:, 0] * s["std"] + s["mean"], y[val] * s["std"] + s["mean"]
        ss_res, ss_tot = float(((p - t) ** 2).sum()), float(((t - t.mean()) ** 2).sum()) or 1.0
        metrics = {"mae": float(np.abs(p - t).mean()), "r2": 1 - ss_res / ss_tot}
    metrics.update({"train_rows": int(len(tr)), "val_rows": int(len(val)), "train_seconds": round(time.time() - t0, 2)})

    # the stored .tflite must give the same answers as the trained model
    x0 = encode_row(enc, sample)
    lite_out = _run_tflite(tflite, np.concatenate([x0]))
    ref = predict(x0)
    if not np.allclose(lite_out, ref, atol=1e-4):
        raise RuntimeError("TFLite output does not match the trained model.")

    meta = dict(enc)
    meta.update({"format": "circuitsim-tflite/1", "trainer": backend, "layers": sizes, "metrics": metrics,
                 "sample_input": sample, "sample_output": lite_out[0].tolist(), "hidden_units": hidden,
                 "sha256": hashlib.sha256(tflite).hexdigest(), "bytes": len(tflite)})
    return tflite, meta
