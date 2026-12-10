from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from crypto import (
    array_to_base64_png,
    build_pixel_trace,
    bytes_to_rgb_array,
    generate_key_image,
    xor_images,
)

app = FastAPI(title="Vernam Image XOR API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


async def read_image_upload(upload: UploadFile):
    data = await upload.read()
    if not data:
        raise HTTPException(status_code=400, detail=f"Empty file: {upload.filename}")
    try:
        return bytes_to_rgb_array(data)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid image file: {upload.filename}") from exc


@app.get("/api/health")
def health_check():
    return {"status": "ok"}


@app.post("/api/encrypt")
async def encrypt_endpoint(
    image: UploadFile = File(...),
    key_image: UploadFile | None = File(None),
):
    plain_arr = await read_image_upload(image)
    if key_image is not None and key_image.filename:
        key_arr = await read_image_upload(key_image)
    else:
        key_arr = generate_key_image(plain_arr.shape)

    cipher_arr = xor_images(plain_arr, key_arr)
    h, w, _ = cipher_arr.shape
    plain_aligned = plain_arr[:h, :w, :3]
    key_aligned = key_arr[:h, :w, :3]

    return {
        "encrypted_b64": array_to_base64_png(cipher_arr),
        "key_b64": array_to_base64_png(key_aligned),
        "dimensions": {"width": w, "height": h},
        "pixel_trace": build_pixel_trace(plain_aligned, key_aligned, cipher_arr),
    }


@app.post("/api/decrypt")
async def decrypt_endpoint(
    encrypted_image: UploadFile = File(...),
    key_image: UploadFile = File(...),
):
    cipher_arr = await read_image_upload(encrypted_image)
    key_arr = await read_image_upload(key_image)
    plain_arr = xor_images(cipher_arr, key_arr)
    h, w, _ = plain_arr.shape

    return {
        "decrypted_b64": array_to_base64_png(plain_arr),
        "dimensions": {"width": w, "height": h},
    }


@app.post("/api/crack-reuse")
async def crack_reuse_endpoint(
    cipher_1: UploadFile = File(...),
    cipher_2: UploadFile = File(...),
):
    c1_arr = await read_image_upload(cipher_1)
    c2_arr = await read_image_upload(cipher_2)
    leaked_arr = xor_images(c1_arr, c2_arr)
    h, w, _ = leaked_arr.shape

    return {
        "leaked_b64": array_to_base64_png(leaked_arr),
        "dimensions": {"width": w, "height": h},
    }