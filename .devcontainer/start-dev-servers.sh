#!/usr/bin/env bash
# Runs each time the codespace starts: launches the backend and the Vite dev server in the background.
# Logs: /tmp/books-dev/backend.log and /tmp/books-dev/frontend.log
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
logs=/tmp/books-dev
mkdir -p "$logs"

listening() {
  curl -s -o /dev/null "http://127.0.0.1:$1/"
}

if ! listening 8000; then
  cd "$root/books-backend"
  DATABASE_URL=sqlite:///./books.db UPLOADS_DIR=uploads \
    setsid nohup uv run fastapi dev main.py >"$logs/backend.log" 2>&1 </dev/null &
fi

if ! listening 5173; then
  cd "$root/books-frontend"
  setsid nohup npm run dev -- --port 5173 --strictPort >"$logs/frontend.log" 2>&1 </dev/null &
fi

echo "Dev servers starting. Open the 'Books app' port (5173) and log in as dev / devpassword."
