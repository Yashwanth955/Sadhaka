#!/bin/sh
set -e

echo "[Docker Entrypoint] Starting Sports AI Backend Staging Service..."

# Wait for PostgreSQL to become available if DATABASE_URL is postgresql
if echo "$DATABASE_URL" | grep -q "postgres"; then
  echo "[Docker Entrypoint] Checking database connectivity..."
  python - << 'EOF'
import sys
import time
import os
import psycopg2

db_url = os.environ.get("DATABASE_URL")
max_retries = 30
retry_interval = 2

for attempt in range(1, max_retries + 1):
    try:
        conn = psycopg2.connect(db_url)
        conn.close()
        print(f"[Docker Entrypoint] Database is ready! (Connected on attempt {attempt})")
        sys.exit(0)
    except Exception as err:
        print(f"[Docker Entrypoint] Waiting for database (attempt {attempt}/{max_retries}): {err}")
        time.sleep(retry_interval)

print("[Docker Entrypoint] ERROR: Timed out waiting for database.", file=sys.stderr)
sys.exit(1)
EOF
fi

# Run Alembic migrations to head
echo "[Docker Entrypoint] Running Alembic database migrations..."
alembic upgrade head

# Start Uvicorn server
echo "[Docker Entrypoint] Starting Uvicorn server on 0.0.0.0:8000..."
exec uvicorn src.main:app --host 0.0.0.0 --port 8000
