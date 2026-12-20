# SE BrowserAgent — ForgeAI

> Multi-Agent Software Engineering Pipeline that plans, architects, codes, debugs, and browser-tests full-stack projects — powered by LangGraph, Playwright, and Groq LLMs.

## Architecture

```mermaid
flowchart LR
    A[Planner] --> B[Architect]
    B --> C[Coder]
    C --> D[Save Project]
    D --> E[Terminal]
    E -->|fail & retries left| F[Debugger]
    F --> D
    E -->|success or max retries| G[Browser Agent]
    G --> H[Validate]
    H --> I((END))
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Backend API** | FastAPI + Uvicorn |
| **Agent Orchestration** | LangGraph (StateGraph) |
| **LLM Provider** | Groq (Llama / Mixtral) |
| **Browser Testing** | Playwright (Chromium) |
| **Frontend** | Next.js 14, React 18, Tailwind CSS |
| **Rate Limiting** | SlowAPI |
| **Parsing** | BeautifulSoup4, lxml |

## Prerequisites

- **Python 3.11+**
- **Node.js 20+** and npm
- **Playwright browsers**: installed via `playwright install chromium`
- A **Groq API key** — get one at [console.groq.com](https://console.groq.com)

## Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/your-org/SE-BrowserAgent.git
cd SE-BrowserAgent

# 2. Install Python dependencies
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
playwright install chromium --with-deps

# 3. Install frontend dependencies
npm ci

# 4. Configure environment
cp .env.example .env
# Edit .env and add your GROQ_API_KEY

# 5. Run the backend
python workflow.py

# 6. Run the frontend (separate terminal)
npm run dev
```

The API server starts on **http://localhost:8000** and the frontend on **http://localhost:3000**.

## Docker

```bash
# Build
docker build -t se-browseragent .

# Run
docker run -p 8000:8000 --env-file .env se-browseragent
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Health check — returns status, version, service name |
| `GET` | `/api/forge/stream?query=...` | SSE stream — kicks off the full agent pipeline |
| `GET` | `/api/forge/projects` | List all generated projects |
| `GET` | `/api/forge/{id}/files` | List files in a generated project |
| `GET` | `/api/forge/{id}/download` | Download project as a ZIP archive |
| `GET` | `/api/forge/{id}/preview/{path}` | Serve a file from the generated project |

## Project Structure

```
SE-BrowserAgent/
├── workflow.py            # FastAPI server + LangGraph DAG
├── pipeline.py            # Agent definitions (planner, architect, coder, …)
├── browser_agent.py       # Playwright smoke-test agent
├── src/
│   └── se_browseragent/
│       └── __init__.py
├── app/                   # Next.js frontend
│   ├── page.tsx
│   ├── layout.tsx
│   └── globals.css
├── components/            # React UI components
├── tests/
│   ├── conftest.py
│   ├── test_schemas.py
│   └── test_api.py
├── nginx.conf             # Production reverse-proxy config
├── Dockerfile             # Multi-stage build (Node + Python)
├── .dockerignore
├── .env.example           # Environment variable template
├── pyproject.toml
├── requirements.txt
├── package.json
├── .github/
│   └── workflows/
│       └── ci.yml         # CI pipeline (lint + test, Python 3.11-3.13)
└── README.md
```

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m "feat: add my feature"`
4. Push to the branch: `git push origin feature/my-feature`
5. Open a Pull Request

Please make sure all tests pass (`pytest tests/ -v`) and linting is clean (`ruff check .`) before submitting.

## License

MIT — see [LICENSE](LICENSE) for details.
