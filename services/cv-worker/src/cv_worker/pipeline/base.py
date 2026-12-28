"""Abstract protocol allowing mock vs. SMPL/SMPL-X GPU estimator swap."""

from __future__ import annotations

from typing import Protocol

from cv_worker.schemas import CVAnalyzeRequest, CVAnalyzeResponse


class BodyEstimator(Protocol):
    model_version: str

    def estimate(self, request: CVAnalyzeRequest, exif_stripped: bool) -> CVAnalyzeResponse:
        """
        Execute pose extraction, silhouette segmentation, and height-conditioned
        3D body fitting, returning raw metric estimates + uncertainty bands.
        """
        ...
