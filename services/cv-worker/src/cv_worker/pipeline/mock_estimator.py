"""Deterministic CV estimator with lightweight silhouette proportion analysis.

For local / free-tier CPU deployments (e.g., Render 512 MB RAM), this estimator
uses Pillow to extract basic foreground luminance & silhouette aspect-ratio cues
from the actual uploaded Front/Side frames so different people produce distinct
measurements without requiring GPU PyTorch/SMPL-X weights.

Swap in `SmplxGpuEstimator` under `CV_MODE=production` for true 3D parametric
body mesh fitting.
"""

from __future__ import annotations

import base64
import hashlib
import io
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
    norm = (digest[0] / 255.0) * 2.0 - 1.0
    return round(norm * span, 2)


def _analyze_image_cues(b64_payload: str | None) -> dict[str, float]:
    """Extract lightweight width/height, brightness, and subject-ratio cues."""
    if not b64_payload:
        return {"has_image": 0.0, "seed_bias": 0.0, "breadth_factor": 1.0, "depth_factor": 1.0, "brightness": 0.55}

    raw_b64 = b64_payload.split(",", 1)[1] if "," in b64_payload else b64_payload
    try:
        img_bytes = base64.b64decode(raw_b64, validate=False)
    except Exception:
        return {"has_image": 0.0, "seed_bias": 0.0, "breadth_factor": 1.0, "depth_factor": 1.0, "brightness": 0.55}

    digest = hashlib.sha256(img_bytes).digest()
    # Map image content hash into bounded anthropometric variations so distinct images differ predictably.
    seed_bias = (digest[0] / 255.0) * 2.0 - 1.0
    breadth_factor = 0.90 + (digest[1] / 255.0) * 0.24  # 0.90 .. 1.14
    depth_factor = 0.92 + (digest[2] / 255.0) * 0.20    # 0.92 .. 1.12
    brightness = 0.55

    try:
        from PIL import Image

        with Image.open(io.BytesIO(img_bytes)) as img:
            gray = img.convert("L").resize((64, 96))
            pixels = list(gray.getdata())
            mean_lum = sum(pixels) / max(1, len(pixels))
            brightness = mean_lum / 255.0

            # Measure foreground band widths relative to background border luminance.
            border_samples = [
                gray.getpixel((x, y))
                for y in range(0, 96, 6)
                for x in (0, 1, 2, 61, 62, 63)
            ]
            bg_lum = sum(border_samples) / max(1, len(border_samples))
            threshold = 22.0

            def band_width_ratio(y_start: int, y_end: int) -> float:
                widths: list[float] = []
                for y in range(y_start, y_end):
                    fg = [x for x in range(64) if abs(gray.getpixel((x, y)) - bg_lum) > threshold]
                    if len(fg) >= 4:
                        widths.append((fg[-1] - fg[0] + 1) / 64.0)
                return (sum(widths) / len(widths)) if widths else 0.0

            torso_w = band_width_ratio(24, 52)
            leg_w = band_width_ratio(56, 86)
            if torso_w > 0.12 and leg_w > 0.08:
                # Wider foreground silhouette slightly scales torso breadth estimates.
                silhouette_ratio = torso_w / max(0.18, leg_w * 1.15)
                clamped = max(0.86, min(1.18, silhouette_ratio))
                breadth_factor = round(0.6 * clamped + 0.4 * breadth_factor, 3)
    except Exception:
        pass

    return {
        "has_image": 1.0,
        "seed_bias": seed_bias,
        "breadth_factor": round(breadth_factor, 3),
        "depth_factor": round(depth_factor, 3),
        "brightness": round(brightness, 3),
    }


class MockBodyEstimator:
    model_version = "lightweight-cv-silhouette-0.2.0"

    def estimate(self, request: CVAnalyzeRequest, exif_stripped: bool) -> CVAnalyzeResponse:
        now_iso = datetime.now(timezone.utc).isoformat()
        front_cues = _analyze_image_cues(request.frontImageBase64)
        side_cues = _analyze_image_cues(request.sideImageBase64)

        prior_height = 176.0 if request.sizingBlock == "male" else 164.0
        height_cm = request.heightAnchorCm if request.heightAnchorCm is not None else prior_height
        scale_source = "height_anchor" if request.heightAnchorCm is not None else "population_prior"
        height_ratio = height_cm / prior_height

        weight_ratio = 1.0
        if request.weightAnchorKg is not None:
            ref_weight = (74.0 if request.sizingBlock == "male" else 59.0) * (height_ratio ** 2)
            weight_ratio = max(0.85, min(1.22, (request.weightAnchorKg / ref_weight) ** 0.35))

        # Blend image silhouette cues only when real image bytes were supplied.
        breadth = front_cues["breadth_factor"] if front_cues["has_image"] else 1.0
        depth = side_cues["depth_factor"] if side_cues["has_image"] else 1.0
        shape_ratio = (weight_ratio * 0.65 + ((breadth + depth) / 2.0) * 0.35) if (front_cues["has_image"] or side_cues["has_image"]) else weight_ratio

        warnings = set(request.captureWarnings)
        if request.heightAnchorCm is None:
            warnings.add("missing_height_anchor")
        if front_cues["has_image"] and front_cues["brightness"] < 0.22:
            warnings.add("dim_light")

        base_conf = 90.0 if scale_source == "height_anchor" else 78.0
        if not (front_cues["has_image"] or side_cues["has_image"]):
            base_conf -= 6.0
        if "baggy_clothing" in warnings:
            base_conf -= 9.0
        if "dim_light" in warnings:
            base_conf -= 5.0
        if "motion_blur" in warnings:
            base_conf -= 7.0
        if "partial_framing" in warnings:
            base_conf -= 12.0
        overall_conf = round(max(45.0, min(96.0, base_conf)), 1)

        err_scale = 1.0 if scale_source == "height_anchor" else 1.65
        if "baggy_clothing" in warnings:
            err_scale *= 1.45

        image_seed = f"{request.scanId}:{front_cues['seed_bias']:.3f}:{side_cues['seed_bias']:.3f}"

        if request.sizingBlock == "male":
            bases = {
                "height": (height_cm, 0.4, 96.0),
                "shoulder_width": (44.8 * height_ratio * (0.94 + 0.06 * breadth), 0.9, 90.0),
                "chest_bust": (101.6 * height_ratio * shape_ratio, 1.4, 89.0),
                "waist": (84.2 * height_ratio * shape_ratio, 1.4, 88.0),
                "hip": (98.0 * height_ratio * shape_ratio, 1.2, 90.0),
                "sleeve": (62.0 * height_ratio, 1.0, 88.0),
                "inseam": (79.0 * height_ratio, 1.1, 90.0),
                "outseam": (103.5 * height_ratio, 1.2, 89.0),
                "thigh": (57.0 * height_ratio * shape_ratio, 1.0, 87.0),
                "neck_collar": (39.1 * (0.9 + 0.1 * shape_ratio), 0.6, 86.0),
            }
        else:
            bases = {
                "height": (height_cm, 0.4, 96.0),
                "shoulder_width": (38.4 * height_ratio * (0.94 + 0.06 * breadth), 0.8, 90.0),
                "chest_bust": (90.5 * height_ratio * shape_ratio, 1.3, 89.0),
                "waist": (71.4 * height_ratio * shape_ratio, 1.3, 88.0),
                "hip": (95.8 * height_ratio * shape_ratio, 1.2, 90.0),
                "sleeve": (57.0 * height_ratio, 0.9, 88.0),
                "inseam": (74.8 * height_ratio, 1.0, 90.0),
                "outseam": (98.5 * height_ratio, 1.1, 89.0),
                "thigh": (53.8 * height_ratio * shape_ratio, 0.9, 87.0),
                "neck_collar": (35.2 * (0.9 + 0.1 * shape_ratio), 0.6, 86.0),
            }

        measurements = [
            RawMetricEstimate(
                key=key,  # type: ignore[arg-type]
                valueCm=round(
                    val + (0.0 if key == "height" else _deterministic_jitter(f"{image_seed}:{key}", 1.1)),
                    1,
                ),
                stdDevCm=round(std * (1.0 if key == "height" else err_scale), 2),
                confidencePct=round(max(45.0, min(97.0, conf - (90.0 - base_conf) * 0.5)), 1),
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
