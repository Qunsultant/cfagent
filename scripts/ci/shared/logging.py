"""Shared CI logging helper (one-way, #8758)."""
from __future__ import annotations

import sys


def log(message: str) -> None:
    print(message, flush=True)


def warn(message: str) -> None:
    print(f"::warning::{message}", flush=True)


def error(message: str) -> None:
    print(message, file=sys.stderr, flush=True)
