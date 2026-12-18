#!/usr/bin/env python3
"""Exit 0 when every path is markdown or under docs/. Empty input is not docs-only."""
import sys


def docs_only(paths: list[str]) -> bool:
    cleaned = [path.strip() for path in paths if path.strip()]
    if not cleaned:
        return False
    return all(path.startswith('docs/') or path.endswith('.md') for path in cleaned)


if __name__ == '__main__':
    raise SystemExit(0 if docs_only(sys.stdin.read().splitlines()) else 1)
