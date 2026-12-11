#!/usr/bin/env bash
# Runs once when the codespace is created: installs dependencies and seeds the dev database.
set -euo pipefail
cd "$(dirname "$0")/.."

pip install --quiet uv

(cd books-frontend && npm ci --no-audit --no-fund)

cd books-backend
uv sync
# Creates the user dev / devpassword with the sample Reading List and 200 generated books.
uv run python scripts/dev_with_sample_data.py --sample-books 200 --no-start
