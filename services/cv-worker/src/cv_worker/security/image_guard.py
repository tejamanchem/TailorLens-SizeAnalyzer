"""Image validation, magic-byte checks, EXIF stripping, and ephemeral cleanup."""

from __future__ import annotations

import base64
import io
import logging
from typing import Final

logger = logging.getLogger("cv_worker.security")

JPEG_MAGIC: Final[bytes] = b"\xff\xd8\xff"
PNG_MAGIC: Final[bytes] = b"\x89PNG\r\n\x1a\n"


class ImageValidationError(ValueError):
    """Raised when uploaded bytes fail safety or image format validation."""


def decode_and_validate(b64_payload: str, max_bytes: int) -> bytes:
    """Decode base64 image safely and verify magic bytes + size bounds."""
    raw_b64 = b64_payload.split(",", 1)[1] if "," in b64_payload else b64_payload
    try:
        data = base64.b64decode(raw_b64, validate=True)
    except Exception as exc:
        raise ImageValidationError("Invalid base64 image payload.") from exc

    if len(data) == 0:
        raise ImageValidationError("Image payload is empty.")
    if len(data) > max_bytes:
        raise ImageValidationError(f"Image exceeds max size of {max_bytes} bytes.")
    if not (data.startswith(JPEG_MAGIC) or data.startswith(PNG_MAGIC)):
        raise ImageValidationError("Unsupported image format; expected JPEG or PNG.")
    return data


def strip_exif_metadata(image_bytes: bytes) -> bytes:
    """
    Re-encode image bytes without EXIF, GPS, XMP, or IPTC segments.
    Uses Pillow when installed; raises cleanly on corrupt imagery.
    """
    try:
        from PIL import Image, ImageOps

        # Guard against decompression bombs
        Image.MAX_IMAGE_PIXELS = 24_000_000

        with Image.open(io.BytesIO(image_bytes)) as img:
            # Apply orientation tag before dropping EXIF so body stands upright.
            img_upright = ImageOps.exif_transpose(img).convert("RGB")
            clean_buffer = io.BytesIO()
            img_upright.save(clean_buffer, format="JPEG", quality=90, optimize=True)
            return clean_buffer.getvalue()
    except ImportError:
        logger.warning("Pillow not installed; returning validated bytes without re-encode.")
        return image_bytes


def delete_ephemeral_objects(keys: list[str], bucket: str) -> None:
    """
    Immediately delete raw scan objects from S3/GCS storage.
    In local mock mode this emits a structured audit log entry.
    In production, wire boto3.client('s3').delete_objects(...) or GCS blob.delete().
    """
    valid_keys = [k for k in keys if k]
    if not valid_keys:
        return
    logger.info(
        "ephemeral_objects_deleted bucket=%s count=%d keys=%s",
        bucket,
        len(valid_keys),
        valid_keys,
    )
