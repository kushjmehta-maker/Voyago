"""Prompt registry for the Voyago AI worker.

Usage::

    from app.prompts import get_prompt

    prompt = get_prompt("extractor.v3")
    # prompt.system -> str
    # prompt.build_user(...) -> str
    # prompt.version -> str
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable


@dataclass
class Prompt:
    version: str
    system: str
    build_user: Callable[..., str]


_registry: dict[str, Prompt] = {}


def register(prompt: Prompt) -> None:
    _registry[prompt.version] = prompt


def get_prompt(version: str) -> Prompt:
    if version not in _registry:
        raise KeyError(f"Unknown prompt version: {version!r}")
    return _registry[version]


# Auto-register prompts on import
from app.prompts import extractor_v3 as _  # noqa: E402, F401
