# ── Stage 1: Frontend Build ──
FROM node:20-slim AS frontend-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY app/ app/
COPY components/ components/
COPY tailwind.config.js postcss.config.js next.config.js tsconfig.json ./
COPY app/globals.css app/globals.css
ENV NODE_ENV=production
RUN npm run build

# ── Stage 2: Python Runtime ──
FROM python:3.12-slim AS runtime
WORKDIR /app

# Install system dependencies for Playwright
RUN apt-get update && apt-get install -y --no-install-recommends \
    wget gnupg2 curl \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && playwright install chromium --with-deps

# Copy application code
COPY workflow.py pipeline.py browser_agent.py ./
COPY config.py auth.py sandbox.py state.py observability.py llm_provider.py ./
COPY src/ src/
COPY nginx.conf ./

# Copy frontend build
COPY --from=frontend-build /app/out ./out

# Create output directory
RUN mkdir -p generated_projects

# Non-root user for security
RUN groupadd -r forgeai && useradd -r -g forgeai -d /app forgeai \
    && chown -R forgeai:forgeai /app
USER forgeai

# Environment
ENV HOST=0.0.0.0
ENV PORT=8000
ENV PYTHONUNBUFFERED=1

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health')"

CMD ["python", "workflow.py"]
