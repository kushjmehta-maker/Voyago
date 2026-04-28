"""Pydantic schemas for the AI worker HTTP API."""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel


class ExtractRequest(BaseModel):
    media_id: str
    source_url: str
    source: str  # 'instagram' | 'youtube'
    title: Optional[str] = None
    caption: Optional[str] = None
    author_username: Optional[str] = None
    # Pre-computed OCR lines from TS orchestrator (optional)
    ocr_lines: Optional[list[str]] = None


class CandidateOut(BaseModel):
    name: str
    name_specificity: str
    category: str
    vibes: list[str]
    city_hint: Optional[str]
    country_hint: Optional[str]
    lat_hint: Optional[float]
    lng_hint: Optional[float]
    confidence: float
    evidence: str


class ExtractResponse(BaseModel):
    media_id: str
    model_version: str
    candidates: list[CandidateOut]
    vibe_signals: dict[str, float]
    non_place_observations: list[str]
    input_hash: str
    cost_usd: Optional[float]
    duration_ms: int
    status: str  # 'succeeded' | 'partial' | 'failed'
    failed_reason: Optional[str] = None
