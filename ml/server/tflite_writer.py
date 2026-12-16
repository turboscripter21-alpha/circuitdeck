"""Write a float32 MLP straight to a .tflite file (TFLite flatbuffer schema v3), written by us.

Why: TensorFlow needs ~600 MB of RAM just to import, more than a free 512 MB host has.
This writer needs only 'flatbuffers' + NumPy and produces a normal .tflite that
ai-edge-litert (LiteRT) on the Pi loads like any converter output.

Graph: input [1, n_in] -> FULLY_CONNECTED(+RELU) ... -> FULLY_CONNECTED -> [SOFTMAX]
Field numbers follow tensorflow/lite/schema/schema.fbs.
"""
import flatbuffers
import numpy as np

FULLY_CONNECTED, SOFTMAX = 9, 25            # BuiltinOperator
OPT_FULLY_CONNECTED, OPT_SOFTMAX = 8, 9      # BuiltinOptions union types
ACT_NONE, ACT_RELU = 0, 1                    # ActivationFunctionType


def _bytes_vector(b: flatbuffers.Builder, data: bytes, align: int = 16) -> int:
    b.StartVector(1, len(data), align)
    b.head = b.head - len(data)
    b.Bytes[b.head:b.head + len(data)] = data
    return b.EndVector(len(data))


def _int_vector(b, values) -> int:
    b.StartVector(4, len(values), 4)
    for v in reversed(values):
        b.PrependInt32(int(v))
    return b.EndVector(len(values))


def _offset_vector(b, offs) -> int:
    b.StartVector(4, len(offs), 4)
    for o in reversed(offs):
        b.PrependUOffsetTRelative(o)
    return b.EndVector(len(offs))


def mlp_to_tflite(weights, biases, softmax: bool, input_name: str = "features", output_name: str = "output") -> bytes:
    """weights[i]: (in, out) float32 as used in x @ W + b. ReLU after every layer but the last."""
    b = flatbuffers.Builder(4096)
    n_layers = len(weights)
    # buffers: 0 = empty (required), then W, b per layer
    buf_data = [b""]
    tensors = []  # (name, shape, buffer_index)
    tensors.append((input_name, [1, weights[0].shape[0]], 0))
    ops = []      # (opcode_index, inputs, outputs, options_type, act)
    prev = 0
    for i, (W, bias) in enumerate(zip(weights, biases)):
        W = np.ascontiguousarray(np.asarray(W, np.float32).T)  # TFLite FC weights are [out, in]
        bias = np.asarray(bias, np.float32)
        buf_data += [W.tobytes(), bias.tobytes()]
        wi = len(tensors); tensors.append((f"dense_{i}/kernel", list(W.shape), len(buf_data) - 2))
        bi = len(tensors); tensors.append((f"dense_{i}/bias", [W.shape[0]], len(buf_data) - 1))
        last = i == n_layers - 1
        name = (output_name if (last and not softmax) else f"dense_{i}")
        oi = len(tensors); tensors.append((name, [1, W.shape[0]], 0))
        ops.append((0, [prev, wi, bi], [oi], OPT_FULLY_CONNECTED, ACT_NONE if last else ACT_RELU))
        prev = oi
    if softmax:
        oi = len(tensors); tensors.append((output_name, tensors[prev][1], 0))
        ops.append((1, [prev], [oi], OPT_SOFTMAX, None))
        prev = oi

    # --- build bottom-up (flatbuffers are written back to front)
    buf_offs = []
    for data in buf_data:
        vec = _bytes_vector(b, data) if data else None
        b.StartObject(3)
        if vec is not None:
            b.PrependUOffsetTRelativeSlot(0, vec, 0)
        buf_offs.append(b.EndObject())
    buffers = _offset_vector(b, buf_offs)

    t_offs = []
    for name, shape, buf in tensors:
        n_off, s_off = b.CreateString(name), _int_vector(b, shape)
        b.StartObject(8)
        b.PrependUOffsetTRelativeSlot(0, s_off, 0)
        b.PrependInt8Slot(1, 0, 0)  # FLOAT32
        b.PrependUint32Slot(2, buf, 0)
        b.PrependUOffsetTRelativeSlot(3, n_off, 0)
        t_offs.append(b.EndObject())
    tensors_vec = _offset_vector(b, t_offs)

    op_offs = []
    for opcode, ins, outs, opt_type, act in ops:
        if opt_type == OPT_FULLY_CONNECTED:
            b.StartObject(4)
            b.PrependInt8Slot(0, act, 0)
            opt = b.EndObject()
        else:
            b.StartObject(1)
            b.PrependFloat32Slot(0, 1.0, 0.0)
            opt = b.EndObject()
        i_off, o_off = _int_vector(b, ins), _int_vector(b, outs)
        b.StartObject(5)
        b.PrependUint32Slot(0, opcode, 0)
        b.PrependUOffsetTRelativeSlot(1, i_off, 0)
        b.PrependUOffsetTRelativeSlot(2, o_off, 0)
        b.PrependUint8Slot(3, opt_type, 0)
        b.PrependUOffsetTRelativeSlot(4, opt, 0)
        op_offs.append(b.EndObject())
    ops_vec = _offset_vector(b, op_offs)

    sg_in, sg_out, sg_name = _int_vector(b, [0]), _int_vector(b, [prev]), b.CreateString("main")
    b.StartObject(5)
    b.PrependUOffsetTRelativeSlot(0, tensors_vec, 0)
    b.PrependUOffsetTRelativeSlot(1, sg_in, 0)
    b.PrependUOffsetTRelativeSlot(2, sg_out, 0)
    b.PrependUOffsetTRelativeSlot(3, ops_vec, 0)
    b.PrependUOffsetTRelativeSlot(4, sg_name, 0)
    subgraphs = _offset_vector(b, [b.EndObject()])

    oc_offs = []
    for code in ([FULLY_CONNECTED, SOFTMAX] if softmax else [FULLY_CONNECTED]):
        b.StartObject(4)
        b.PrependInt8Slot(0, code, 0)       # deprecated_builtin_code (still read by older runtimes)
        b.PrependInt32Slot(2, 1, 0)         # version
        b.PrependInt32Slot(3, code, 0)      # builtin_code
        oc_offs.append(b.EndObject())
    opcodes = _offset_vector(b, oc_offs)

    desc = b.CreateString("CircuitSim MLP (own TFLite writer)")
    b.StartObject(8)
    b.PrependUint32Slot(0, 3, 0)
    b.PrependUOffsetTRelativeSlot(1, opcodes, 0)
    b.PrependUOffsetTRelativeSlot(2, subgraphs, 0)
    b.PrependUOffsetTRelativeSlot(3, desc, 0)
    b.PrependUOffsetTRelativeSlot(4, buffers, 0)
    b.Finish(b.EndObject(), file_identifier=b"TFL3")
    return bytes(b.Output())
