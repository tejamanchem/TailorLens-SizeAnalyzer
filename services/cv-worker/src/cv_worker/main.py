from __future__ import annotations

import hmac
import logging

from fastapi import Depends, FastAPI, Header, HTTPException, status

from cv_worker.config import settings
from cv_worker.pipeline.base import BodyEstimator
from cv_worker.pipeline.mock_estimator import MockBodyEstimator
from cv_worker.schemas import CVAnalyzeRequest, CVAnalyzeResponse
from cv_worker.security.image_guard import (
    ImageValidationError,
    decode_and_validate,
    delete_ephemeral_objects,
    strip_exif_metadata,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("cv_worker.api")

app = FastAPI(
    title="TailorLens CV Worker",
    version="0.1.0",
    docs_url="/docs",
)


def get_estimator() -> BodyEstimator:
    if settings.mode == "mock":
        return MockBodyEstimator()
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Production SMPL/SMPL-X GPU estimator weights are not mounted yet. Set CV_MODE=mock for local runs.",
    )


def verify_internal_api_key(x_internal_api_key: str | None = Header(default=None)) -> None:
    if not x_internal_api_key or not hmac.compare_digest(x_internal_api_key, settings.internal_api_key):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Internal-API-Key header.",
        )


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "mode": settings.mode,
        "modelVersion": MockBodyEstimator.model_version if settings.mode == "mock" else "unconfigured",
    }


@app.post(
    "/internal/v1/analyze",
    response_model=CVAnalyzeResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def analyze_scan(
    request: CVAnalyzeRequest,
    estimator: BodyEstimator = Depends(get_estimator),
) -> CVAnalyzeResponse:
    """
    Internal endpoint called by the Node.js API / queue worker.
    Guarantees EXIF stripping before inference and immediate object cleanup
    inside the `finally` block even if inference fails.
    """
    object_keys = [k for k in [request.frontObjectKey, request.sideObjectKey] if k]
    exif_stripped = False
    clean_buffers: list[bytes] = []

    try:
        # Optional inline base64 images supported for fast local E2E testing
        for b64 in (request.frontImageBase64, request.sideImageBase64):
            if b64:
                raw_bytes = decode_and_validate(b64, max_bytes=settings.max_image_bytes)
                clean_buffers.append(strip_exif_metadata(raw_bytes))
                exif_stripped = True

        logger.info(
            "cv_analyze_start scan_id=%s block=%s has_height_anchor=%s mode=%s",
            request.scanId,
            request.sizingBlock,
            request.heightAnchorCm is not None,
            settings.mode,
        )
        return estimator.estimate(request, exif_stripped=exif_stripped or len(object_keys) > 0)
    except ImageValidationError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    finally:
        # Drop references to in-memory image buffers immediately
        clean_buffers.clear()
        if settings.auto_delete_objects and object_keys:
            delete_ephemeral_objects(object_keys, bucket=settings.s3_bucket)
