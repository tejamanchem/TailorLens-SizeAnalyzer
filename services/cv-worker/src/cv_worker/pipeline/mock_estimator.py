"""Deterministic mocked CV estimator for local end-to-end development."""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone

from cv_worker.schemas import (
    CVAnalyzeRequest,
    CVAnalyzeResponse,
    ConfidenceBand,
    PipelineEventStamp,
    RawMetricEstimate,
)


def _confidence_band(pct: float) -> ConfidenceBand:
    if pct >= 85.0:
        return "high"
    if pct >= 70.0:
        return "medium"
    return "low"


def _deterministic_jitter(seed: str, span: float) -> float:
    digest = hashlib.sha256(seed.encode("utf-8")).digest()
    norm = (digest[0] / 255.0) * 2.0 - 1.0  # -1.0 .. +1.0
    return round(norm * span, 2)


class MockBodyEstimator:
    """
    Replaces MediaPipe/YOLO-Pose + SegFormer + SMPL-X locally so the mobile app,
    Fastify API, sizing engine, and SSE progress flow can run end-to-end without a GPU.
    """

    model_version = "mock-smplx-bridge-0.1.0"

    def estimate(self, request: CVAnalyzeRequest, exif_stripped: bool) -> CVAnalyzeResponse:
        now_iso = datetime.now(timezone.utc).isoformat()
        prior_height = 176.0 if request.sizingBlock == "male" else 164.0
        height_cm = request.heightAnchorCm if request.heightAnchorCm is not None else prior_height
        scale_source = "height_anchor" if request.heightAnchorCm is not None else "population_prior"
        height_ratio = height_cm / prior_height

        # Optional mild BMI-style adjustment when weight anchor is supplied.
        weight_ratio = 1.0
        if request.weightAnchorKg is not None:
            ref_weight = (74.0 if request.sizingBlock == "male" else 59.0) * (height_ratio ** 2)
            weight_ratio = max(0.86, min(1.20, (request.weightAnchorKg / ref_weight) ** 0.35))

        warnings = set(request.captureWarnings)
        if request.heightAnchorCm is None:
            warnings.add("missing_height_anchor")

        base_conf = 92.0 if scale_source == "height_anchor" else 80.0
        if "baggy_clothing" in warnings:
            base_conf -= 9.0
        if "dim_light" in warnings:
            base_conf -= 4.0
        if "motion_blur" in warnings:
            base_conf -= 7.0
        if "partial_framing" in warnings:
            base_conf -= 12.0
        overall_conf = round(max(45.0, min(97.0, base_conf)), 1)

        err_scale = 1.0 if scale_source == "height_anchor" else 1.65
        if "baggy_clothing" in warnings:
            err_scale *= 1.45

        if request.sizingBlock == "male":
            bases = {
                "height": (height_cm, 0.4, 96.0),
                "shoulder_width": (44.8 * height_ratio, 0.8, 92.0),
                "chest_bust": (101.6 * height_ratio * weight_ratio, 1.3, 91.0),
                "waist": (84.2 * height_ratio * weight_ratio, 1.3, 90.0),
                "hip": (98.0 * height_ratio * weight_ratio, 1.1, 92.0),
                "sleeve": (62.0 * height_ratio, 0.9, 89.0),
                "inseam": (79.0 * height_ratio, 1.0, 91.0),
                "outseam": (103.5 * height_ratio, 1.1, 90.0),
                "thigh": (57.0 * height_ratio * weight_ratio, 0.9, 88.0),
                "neck_collar": (39.1 * weight_ratio, 0.5, 87.0),
            }
        else:
            bases = {
                "height": (height_cm, 0.4, 96.0),
                "shoulder_width": (38.4 * height_ratio, 0.7, 92.0),
                "chest_bust": (90.5 * height_ratio * weight_ratio, 1.2, 91.0),
                "waist": (71.4 * height_ratio * weight_ratio, 1.2, 90.0),
                "hip": (95.8 * height_ratio * weight_ratio, 1.1, 92.0),
                "sleeve": (57.0 * height_ratio, 0.8, 89.0),
                "inseam": (74.8 * height_ratio, 0.9, 91.0),
                "outseam": (98.5 * height_ratio, 1.0, 90.0),
                "thigh": (53.8 * height_ratio * weight_ratio, 0.8, 88.0),
                "neck_collar": (35.2 * weight_ratio, 0.5, 87.0),
            }

        measurements = [
            RawMetricEstimate(
                key=key,  # type: ignore[arg-type]
                valueCm=round(val + (0.0 if key == "height" else _deterministic_jitter(f"{request.scanId}:{key}", 0.7)), 1),
                stdDevCm=round(std * (1.0 if key == "height" else err_scale), 2),
                confidencePct=round(max(45.0, min(98.0, conf - (92.0 - base_conf) * 0.5)), 1),
            )
            for key, (val, std, conf) in bases.items()
        ]

        events = [
            PipelineEventStamp(eventType="photo.uploaded", progressPct=10, timestamp=now_iso),
            PipelineEventStamp(eventType="pose.extracted", progressPct=35, timestamp=now_iso),
            PipelineEventStamp(eventType="mesh.fitted", progressPct=75, timestamp=now_iso),
        ]

        return CVAnalyzeResponse(
            scanId=request.scanId,
            cvModelVersion=self.model_version,
            scaleSource=scale_source,
            overallConfidencePct=overall_conf,
            overallConfidenceBand=_confidence_band(overall_conf),
            photosDeletedAt=now_iso,
            exifStripped=exif_stripped,
            events=events,
            measurements=measurements,
        )
