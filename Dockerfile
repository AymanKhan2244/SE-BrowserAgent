# ── Stage 1: Frontend Build ──
FROM node:20-slim AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY frontend/ ./
ENV NODE_ENV=production
RUN npm run build

# ── Stage 2: Python Runtime ──
FROM python:3.12-slim AS runtime
WORKDIR /app

# Install system dependencies for Playwright
RUN apt-get update && apt-get install -y --no-install-recommends \
    wget gnupg2 curl libatomic1 \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies & Chromium browser into shared path
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && playwright install chromium --with-deps

# Copy backend application code
COPY backend/ ./backend/
COPY nginx.conf ./

# Copy frontend build
COPY --from=frontend-build /app/frontend/out ./frontend/out

# Create output directory
RUN mkdir -p generated_projects

# Non-root user for security
RUN groupadd -r forgeai && useradd -r -g forgeai -d /app forgeai \
    && chown -R forgeai:forgeai /app /ms-playwright
USER forgeai

# Environment
ENV HOST=0.0.0.0
ENV PORT=8000
ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health')"

CMD ["python", "-m", "backend.workflow"]
