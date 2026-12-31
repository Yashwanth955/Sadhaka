# Sports AI Backend — Staging / Production Dockerfile
# Python 3.12 slim base with reproducible dependency installation
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Install system dependencies needed for curl (health check) and libpq (postgres)
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    libpq5 \
    && rm -rf /var/lib/apt/lists/*

# Install python dependencies
COPY backend/requirements.txt .
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

# Copy backend source code and migration scripts
COPY backend/alembic.ini .
COPY backend/alembic alembic/
COPY backend/src src/
COPY backend/scripts scripts/
COPY backend/docker-entrypoint.sh .

# Copy web dashboards (exclude design mockups and utility scripts)
COPY coach/index.html coach/app.js coach/styles.css coach/favicon.png coach/logo.png ./coach/
COPY admin/index.html admin/app.js admin/styles.css admin/favicon.png admin/logo.png ./admin/

RUN chmod +x docker-entrypoint.sh

# Create media and secrets directories and non-root user
RUN mkdir -p /app/media /app/secrets && \
    addgroup --system appgroup && adduser --system --ingroup appgroup appuser && \
    chown -R appuser:appgroup /app /app/media /app/secrets
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=20s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:8000/api/v1/health || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
