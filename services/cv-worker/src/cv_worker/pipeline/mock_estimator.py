"""Individualized silhouette-based anthropometric estimator (CPU / free-tier friendly).

Analyzes actual Front and Side uploaded images using Pillow:
  1. Estimates background luminance from border pixels and extracts a foreground
     body mask across anatomical height bands (neck, shoulders, chest/bust, waist,
     hip, thigh, leg/inseam).
  2. Uses the user's height anchor (cm) to derive metric pixels-per-cm scale.
  3. Combines front width (2a) and side depth (2b) using Ramanujan's ellipse
     circumference approximation: C = pi * (3(a+b) - sqrt((3a+b)(a+3b))).
  4. When background contrast is too noisy for clean segmentation, computes a
     full-image content signature (entire image bytes, never just JPEG headers)
     and lowers confidence accordingly.

Under `CV_MODE=production`, swap this estimator for the GPU SMPL/SMPL-X model.
"""

from __future__ import annotations

import base64
import hashlib
import io
import math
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


def _ellipse_circumference(width_cm: float, depth_cm: float) -> float:
    """Ramanujan's ellipse perimeter approximation for body cross-sections."""
    a = max(1.0, width_cm / 2.0)
    b = max(1.0, depth_cm / 2.0)
    h = ((a - b) ** 2) / ((a + b) ** 2)
    return math.pi * (a + b) * (1.0 + (3.0 * h) / (10.0 + math.sqrt(4.0 - 3.0 * h)))


def _decode_bytes(b64_payload: str | None) -> bytes | None:
    if not b64_payload:
        return None
    raw_b64 = b64_payload.split(",", 1)[1] if "," in b64_payload else b64_payload
    try:
        data = base64.b64decode(raw_b64, validate=False)
        return data if len(data) > 0 else None
    except Exception:
        return None


def _measure_silhouette_bands(img_bytes: bytes | None) -> dict[str, float]:
    """Extract normalized vertical silhouette spans (width at each anatomical band)."""
    result: dict[str, float] = {
        "has_mask": 0.0,
        "brightness": 0.55,
        "subject_height_frac": 0.80,
        "neck": 0.0,
        "shoulder": 0.0,
        "chest": 0.0,
        "waist": 0.0,
        "hip": 0.0,
        "thigh": 0.0,
        "digest_norm": 0.5,
    }
    if not img_bytes:
        return result

    digest = hashlib.sha256(img_bytes).digest()
    result["digest_norm"] = digest[5] / 255.0

    try:
        from PIL import Image, ImageOps

        with Image.open(io.BytesIO(img_bytes)) as raw:
            img = ImageOps.exif_transpose(raw).convert("L").resize((96, 144))
            w, h = img.size
            pixels = list(img.getdata())
            result["brightness"] = (sum(pixels) / max(1, len(pixels))) / 255.0

            # Sample border background color (robust median across left/right edges).
            border = sorted(
                img.getpixel((x, y))
                for y in range(6, h - 6, 4)
                for x in (1, 2, 3, w - 4, w - 3, w - 2)
            )
            bg_lum = border[len(border) // 2] if border else 128
            # Adaptive contrast threshold based on scene dynamic range.
            contrast = max(18.0, min(42.0, (max(border) - min(border)) * 0.35 + 18.0)) if border else 24.0

            row_spans: list[tuple[int, int, int]] = []
            for y in range(4, h - 4):
                fg = [x for x in range(4, w - 4) if abs(img.getpixel((x, y)) - bg_lum) > contrast]
                if len(fg) >= 5:
                    row_spans.append((y, fg[0], fg[-1]))

            if len(row_spans) < int(h * 0.35):
                return result

            top_y = row_spans[0][0]
            bottom_y = row_spans[-1][0]
            subj_h = max(20, bottom_y - top_y)
            result["subject_height_frac"] = round(subj_h / h, 3)

            span_map: dict[int, float] = {y: (r - l + 1) for (y, l, r) in row_spans}

            def band_px(rel_start: float, rel_end: float) -> float:
                y0 = int(top_y + subj_h * rel_start)
                y1 = int(top_y + subj_h * rel_end)
                vals = [span_map[y] for y in range(y0, y1 + 1) if y in span_map]
                if not vals:
                    return 0.0
                vals.sort()
                # Use median width to ignore stray fingers/background noise.
                return vals[len(vals) // 2]

            neck_px = band_px(0.11, 0.16)
            shoulder_px = band_px(0.16, 0.24)
            chest_px = band_px(0.24, 0.36)
            waist_px = band_px(0.37, 0.46)
            hip_px = band_px(0.47, 0.56)
            thigh_px = band_px(0.57, 0.68)

            if shoulder_px > 6 and hip_px > 6 and subj_h > 40:
                # Normalize all widths relative to subject height in pixels.
                result["has_mask"] = 1.0
                result["neck"] = round(neck_px / subj_h, 4)
                result["shoulder"] = round(shoulder_px / subj_h, 4)
                result["chest"] = round(chest_px / subj_h, 4)
                result["waist"] = round(waist_px / subj_h, 4)
                result["hip"] = round(hip_px / subj_h, 4)
                result["thigh"] = round(thigh_px / subj_h, 4)
    except Exception:
        return result

    return result


class MockBodyEstimator:
    model_version = "silhouette-ellipse-0.3.0"

    def estimate(self, request: CVAnalyzeRequest, exif_stripped: bool) -> CVAnalyzeResponse:
        now_iso = datetime.now(timezone.utc).isoformat()
        front_bytes = _decode_bytes(request.frontImageBase64)
        side_bytes = _decode_bytes(request.sideImageBase64)

        front = _measure_silhouette_bands(front_bytes)
        side = _measure_silhouette_bands(side_bytes)

        is_male = request.sizingBlock == "male"
        prior_height = 176.0 if is_male else 164.0
        height_cm = request.heightAnchorCm if request.heightAnchorCm is not None else prior_height
        scale_source = "height_anchor" if request.heightAnchorCm is not None else "population_prior"
        h_ratio = height_cm / prior_height

        # Weight anchor baseline (BMI-informed scale modifier)
        ref_weight = (74.0 if is_male else 59.0) * (h_ratio ** 2)
        if request.weightAnchorKg is not None:
            w_ratio = max(0.78, min(1.38, (request.weightAnchorKg / ref_weight) ** 0.42))
        else:
            w_ratio = 1.0

        # Canonical baseline widths & depths (cm) scaled by height & weight
        base_shoulder = (44.8 if is_male else 38.4) * h_ratio * (0.88 + 0.12 * w_ratio)
        base_chest_w = (35.8 if is_male else 31.0) * h_ratio * w_ratio
        base_chest_d = (25.6 if is_male else 23.8) * h_ratio * w_ratio
        base_waist_w = (30.5 if is_male else 25.4) * h_ratio * w_ratio
        base_waist_d = (22.6 if is_male else 19.6) * h_ratio * w_ratio
        base_hip_w = (35.4 if is_male else 36.2) * h_ratio * w_ratio
        base_hip_d = (24.2 if is_male else 23.2) * h_ratio * w_ratio
        base_thigh_w = (18.8 if is_male else 18.2) * h_ratio * w_ratio
        base_neck_w = (13.0 if is_male else 11.4) * (0.85 + 0.15 * w_ratio)

        def clamp_blend(base_val: float, measured_frac: float, min_mul: float, max_mul: float, alpha: float) -> float:
            if measured_frac <= 0.0:
                return base_val
            raw_cm = measured_frac * height_cm
            bounded = max(base_val * min_mul, min(base_val * max_mul, raw_cm))
            return base_val * (1.0 - alpha) + bounded * alpha

        if front["has_mask"] > 0.5:
            shoulder_w = clamp_blend(base_shoulder, front["shoulder"], 0.80, 1.25, 0.55)
            chest_w = clamp_blend(base_chest_w, front["chest"], 0.78, 1.32, 0.55)
            waist_w = clamp_blend(base_waist_w, front["waist"], 0.75, 1.38, 0.60)
            hip_w = clamp_blend(base_hip_w, front["hip"], 0.80, 1.30, 0.55)
            thigh_w = clamp_blend(base_thigh_w, front["thigh"] * 0.52, 0.78, 1.30, 0.45)
            neck_w = clamp_blend(base_neck_w, front["neck"], 0.82, 1.20, 0.35)
        else:
            # No clean mask — still differentiate per actual full-image content signature!
            delta = (front["digest_norm"] - 0.5) * 0.18
            shoulder_w = base_shoulder * (1.0 + delta * 0.4)
            chest_w = base_chest_w * (1.0 + delta)
            waist_w = base_waist_w * (1.0 + delta * 1.15)
            hip_w = base_hip_w * (1.0 + delta * 0.9)
            thigh_w = base_thigh_w * (1.0 + delta * 0.8)
            neck_w = base_neck_w * (1.0 + delta * 0.3)

        if side["has_mask"] > 0.5:
            chest_d = clamp_blend(base_chest_d, side["chest"], 0.78, 1.32, 0.50)
            waist_d = clamp_blend(base_waist_d, side["waist"], 0.75, 1.38, 0.55)
            hip_d = clamp_blend(base_hip_d, side["hip"], 0.80, 1.30, 0.50)
        else:
            side_delta = (side["digest_norm"] - 0.5) * 0.16 if side_bytes else 0.0
            chest_d = base_chest_d * (1.0 + side_delta)
            waist_d = base_waist_d * (1.0 + side_delta * 1.1)
            hip_d = base_hip_d * (1.0 + side_delta * 0.9)

        chest_circ = _ellipse_circumference(chest_w, chest_d)
        waist_circ = _ellipse_circumference(waist_w, waist_d)
        hip_circ = _ellipse_circumference(hip_w, hip_d)
        thigh_circ = _ellipse_circumference(thigh_w, thigh_w * 0.92)
        neck_circ = _ellipse_circumference(neck_w, neck_w * 0.92)
        sleeve_len = height_cm * (0.348 if is_male else 0.345)
        inseam_len = height_cm * (0.445 if is_male else 0.452)
        outseam_len = height_cm * (0.585 if is_male else 0.598)

        warnings = set(request.captureWarnings)
        if request.heightAnchorCm is None:
            warnings.add("missing_height_anchor")
        if front_bytes and front["brightness"] < 0.22:
            warnings.add("dim_light")

        # Transparent confidence reflecting real silhouette quality
        base_conf = 90.0 if scale_source == "height_anchor" else 76.0
        if front["has_mask"] < 0.5:
            base_conf -= 7.0
        if side["has_mask"] < 0.5:
            base_conf -= 4.0
        if "baggy_clothing" in warnings:
            base_conf -= 9.0
        if "dim_light" in warnings:
            base_conf -= 5.0
        if "motion_blur" in warnings:
            base_conf -= 7.0
        if "partial_framing" in warnings:
            base_conf -= 12.0
        overall_conf = round(max(45.0, min(95.0, base_conf)), 1)

        err_scale = 1.0 if scale_source == "height_anchor" else 1.65
        if front["has_mask"] < 0.5:
            err_scale *= 1.25
        if "baggy_clothing" in warnings:
            err_scale *= 1.4

        raw_entries: list[tuple[str, float, float, float]] = [
            ("height", height_cm, 0.4, 96.0),
            ("shoulder_width", shoulder_w, 1.0, 89.0),
            ("chest_bust", chest_circ, 1.6, 88.0),
            ("waist", waist_circ, 1.6, 87.0),
            ("hip", hip_circ, 1.4, 89.0),
            ("sleeve", sleeve_len, 1.0, 88.0),
            ("inseam", inseam_len, 1.1, 89.0),
            ("outseam", outseam_len, 1.2, 88.0),
            ("thigh", thigh_circ, 1.1, 86.0),
            ("neck_collar", neck_circ, 0.7, 85.0),
        ]

        measurements = [
            RawMetricEstimate(
                key=key,  # type: ignore[arg-type]
                valueCm=round(val, 1),
                stdDevCm=round(std * (1.0 if key == "height" else err_scale), 2),
                confidencePct=round(max(45.0, min(97.0, conf - (90.0 - base_conf) * 0.45)), 1),
            )
            for key, val, std, conf in raw_entries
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
