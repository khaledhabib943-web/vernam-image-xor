import base64
import io
import secrets
import numpy as np
from PIL import Image


def bytes_to_rgb_array(data: bytes) -> np.ndarray:
    with Image.open(io.BytesIO(data)) as img:
        return np.array(img.convert("RGB"), dtype=np.uint8)


def array_to_base64_png(arr: np.ndarray) -> str:
    img = Image.fromarray(arr.astype(np.uint8), mode="RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def generate_key_image(shape: tuple[int, int, int]) -> np.ndarray:
    total_bytes = int(shape[0] * shape[1] * shape[2])
    raw = secrets.token_bytes(total_bytes)
    return np.frombuffer(raw, dtype=np.uint8).reshape(shape)


def xor_images(img_a: np.ndarray, img_b: np.ndarray) -> np.ndarray:
    min_h = min(img_a.shape[0], img_b.shape[0])
    min_w = min(img_a.shape[1], img_b.shape[1])
    crop_a = img_a[:min_h, :min_w, :3]
    crop_b = img_b[:min_h, :min_w, :3]
    return np.bitwise_xor(crop_a, crop_b)


def build_pixel_trace(plain: np.ndarray, key: np.ndarray, cipher: np.ndarray) -> dict:
    channels = ["R", "G", "B"]
    trace = {}
    for idx, ch in enumerate(channels):
        p_val = int(plain[0, 0, idx])
        k_val = int(key[0, 0, idx])
        c_val = int(cipher[0, 0, idx])
        trace[ch] = {
            "plain_dec": p_val,
            "plain_bin": format(p_val, "08b"),
            "key_dec": k_val,
            "key_bin": format(k_val, "08b"),
            "cipher_dec": c_val,
            "cipher_bin": format(c_val, "08b"),
        }
    return trace