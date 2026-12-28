from typing import Literal

from pydantic import BaseModel, Field

SizingBlock = Literal["male", "female"]
ConfidenceBand = Literal["high", "medium", "low"]
MeasurementKey = Literal[
    "height",
    "shoulder_width",
    "chest_bust",
    "waist",
    "hip",
    "sleeve",
    "inseam",
    "outseam",
    "thigh",
    "neck_collar",
]
CaptureWarning = Literal[
    "baggy_clothing",
    "dim_light",
    "motion_blur",
    "partial_framing",
    "missing_height_anchor",
]


class CVAnalyzeRequest(BaseModel):
    scanId: str = Field(..., min_length=1)
    profileId: str = Field(..., min_length=1)
    sizingBlock: SizingBlock
    heightAnchorCm: float | None = Field(default=None, ge=80, le=250)
    weightAnchorKg: float | None = Field(default=None, ge=15, le=300)
    frontObjectKey: str | None = None
    sideObjectKey: str | None = None
    frontImageBase64: str | None = None
    sideImageBase64: str | None = None
    captureWarnings: list[CaptureWarning] = Field(default_factory=list)


class RawMetricEstimate(BaseModel):
    key: MeasurementKey
    valueCm: float
    stdDevCm: float
    confidencePct: float = Field(..., ge=0, le=100)


class PipelineEventStamp(BaseModel):
    eventType: Literal["photo.uploaded", "pose.extracted", "mesh.fitted"]
    progressPct: int
    timestamp: str


class CVAnalyzeResponse(BaseModel):
    scanId: str
    cvModelVersion: str
    scaleSource: Literal["height_anchor", "population_prior"]
    overallConfidencePct: float
    overallConfidenceBand: ConfidenceBand
    photosDeletedAt: str
    exifStripped: bool
    events: list[PipelineEventStamp]
    measurements: list[RawMetricEstimate]
