# Fabric Analyzer Interface

**Plataforma web de análise colorimétrica e inspeção visual de tecidos com controle operacional, gerencial e integração CFTV/DVR.**

---

## Visão Geral

O sistema combina uma interface web em **Next.js** com um backend em **Python/FastAPI** para captura de vídeo em tempo real (câmeras IP/RTSP, DVR Hikvision/Intelbras/ONVIF e DroidCam), calibração de luz ambiente, comparação colorimétrica ($\Delta E$) e detecção de defeitos em tecidos lisos (OpenCV) e estampados (Anomalib/PatchCore).

### Principais Módulos

- **Painel do Operador (`/painel`)**: calibração de luz ambiente, área de análise, captura de cor de referência, tolerância $\Delta E$, análise em tempo real e relatório de inspeção com detalhamento de defeitos e snapshots.
- **Painel do Gestor (`/gestor`)**: dashboard gerencial, histórico de análises/lotes, cadastro e gestão de funcionários, configuração de DVRs/câmeras e monitoramento CFTV em mosaico.
- **Backend de Visão Computacional (`backend/`)**: streaming MJPEG, calibração colorimétrica, detector clássico (`detector.py`), detector para tecidos estampados (`anomalib_detector.py`), persistência de snapshots/configurações e adaptadores DVR.

---

## Stack Tecnológico

| Camada | Tecnologia |
|--------|------------|
| **Frontend** | Next.js 15.3, React 18.3, TypeScript 5.8 |
| **Estilização & UI** | Tailwind CSS 3.4, Radix UI / shadcn/ui, Lucide React |
| **Estado & Dados** | TanStack Query 5.83, Zod, `pg` (PostgreSQL driver) |
| **Backend** | Python, FastAPI 0.115.11, Uvicorn 0.34.0, Pydantic |
| **Visão Computacional** | OpenCV (`opencv-python`), NumPy, PyTorch / Torchvision |
| **Banco de Dados** | PostgreSQL 16 (`postgres:16-alpine`) |
| **Testes & Qualidade** | Vitest 3.2, Testing Library, ESLint 9.32, Pytest 8+ |
| **Infraestrutura** | Docker & Docker Compose |

---

## Estrutura do Projeto

```text
fabric-analyzer-interface/
├── backend/                     # API FastAPI, streaming e visão computacional
│   ├── routers/                 # Rotas (analysis, calibration, dvr, stream)
│   ├── schemas/                 # Modelos Pydantic (color, common, detector, dvr)
│   ├── dvr_adapters/            # Adaptadores (Hikvision, Intelbras, ONVIF, DroidCam, RTSP, Mock)
│   ├── tests/                   # Testes automatizados com pytest
│   ├── anomalib_detector.py     # Detecção de anomalias para tecidos estampados
│   ├── detector.py              # Detecção clássica (OpenCV / colorimetria)
│   ├── stream_manager.py        # Gerenciamento de stream de vídeo e captura
│   ├── db.py                    # Persistência no PostgreSQL
│   ├── runtime_state.py         # Estado compartilhado em memória
│   ├── server.py                # Entrypoint FastAPI
│   ├── requirements.txt         # Dependências Python
│   └── Dockerfile
├── frontend/                    # Aplicação Next.js (Operador + Gestor)
│   ├── src/
│   │   ├── app/                 # App Router (/painel, /gestor, etc.)
│   │   ├── pages/api/           # API Routes Next.js (auth, analysis, gestor, users)
│   │   ├── components/          # Componentes UI e relatório de inspeção
│   │   ├── hooks/               # Hooks customizados (useAuth, useDashboardData, etc.)
│   │   ├── lib/                 # Utilitários e configurações do sistema
│   │   └── views/               # Views principais das telas
│   ├── middleware.ts            # Proteção de rotas e controle de acesso (RBAC)
│   ├── package.json
│   └── Dockerfile
├── database/
│   ├── init.sql                 # Schema inicial do PostgreSQL
│   └── migrations/              # Migrações SQL incrementais (e rollback em down/)
├── docs/                        # Documentação técnica e relatórios do projeto
│   ├── ARQUITETURA_VISAO_COMPUTACIONAL.md
│   └── RELATORIO_EXECUCAO_ATUALIZADO.md
├── docker-compose.yml           # Orquestração dos serviços (db, backend, frontend)
└── .env.example                 # Template de variáveis de ambiente
```

---

## Quick Start (Docker Compose)

A forma recomendada de subir toda a stack (`db`, `backend` e `frontend`) é via Docker Compose:

```bash
# 1. Clonar o repositório
git clone <repo-url>
cd fabric-analyzer-interface

# 2. Configurar variáveis de ambiente
cp .env.example .env
# Edite o .env com as credenciais da câmera/DVR e SESSION_SECRET

# 3. Subir os containers
docker compose up -d --build
```

Serviços expostos por padrão:
- **Frontend**: `http://localhost:3000`
- **Backend (FastAPI)**: `http://localhost:8090` (healthcheck em `/health`)
- **PostgreSQL**: porta `5433` no host (`5432` na rede interna `app-network`)

---

## Desenvolvimento Local (sem Docker para app)

Você pode manter apenas o banco no Docker (`docker compose up -d db`) e rodar backend e frontend localmente.

### Backend (Python)

```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8090 --reload
```

### Frontend (Next.js)

```bash
cd frontend
npm install   # ou bun install
npm run dev   # porta 3000
```

### Scripts disponíveis no `frontend/package.json`

```bash
npm run dev            # Servidor de desenvolvimento (porta 3000)
npm run build          # Build de produção Next.js
npm run start          # Inicia build de produção
npm run lint           # ESLint
npm run test           # Executa testes Vitest
npm run test:watch     # Vitest em modo watch
npm run camera:install # Instala dependências Python do backend
npm run camera:proxy   # Sobe o backend FastAPI na porta 8090
```

---

## Banco de Dados

O schema e as migrações ficam em `database/` e são inicializados automaticamente pelo container `db` na primeira execução via `/docker-entrypoint-initdb.d`.

Tabelas principais em `database/init.sql`:
- `users`, `profiles`, `user_roles`: usuários, perfis e papéis (`operador` / `gestor`).
- `operator_configurations`: parâmetros de área, luz ambiente, cor de referência, tolerância $\Delta E$ e câmera ativa por operador.
- `analysis_records`: histórico de análises, lotes, métricas colorimétricas, contagem/detalhamento de defeitos e snapshots.
- `dvr_devices`, `camera_devices`, `stream_events`: dispositivos DVR/CFTV, câmeras e eventos de stream.
- `system_runtime_settings`: configurações globais em tempo de execução.

---

## Testes

### Frontend (Vitest)

```bash
cd frontend
npm run test
npm run lint
npm run build
```

### Backend (Pytest)

```bash
cd backend
pytest
```

---

## Variáveis de Ambiente

Veja o arquivo [.env.example](.env.example) na raiz para todas as variáveis suportadas:

- **Banco**: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, `DB_HOST`, `DB_PORT`, `DATABASE_URL`
- **Backend / Câmera**: `BACKEND_PORT`, `CAMERA_IP`, `CAMERA_RTSP_PORT`, `CAMERA_USER`, `CAMERA_PASSWORD`, `CAMERA_CHANNEL`, `OUTPUT_FPS`, `JPEG_QUALITY`, `CONNECT_TIMEOUT_SECONDS`
- **Frontend**: `FRONTEND_PORT`, `NODE_ENV`, `SESSION_SECRET`, `BACKEND_API_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_CAMERA_PROXY_URL`

---

## Documentação Adicional

- [backend/README.md](backend/README.md) — detalhes específicos do backend Python
- [docs/ARQUITETURA_VISAO_COMPUTACIONAL.md](docs/ARQUITETURA_VISAO_COMPUTACIONAL.md) — arquitetura de visão computacional
- [docs/RELATORIO_EXECUCAO_ATUALIZADO.md](docs/RELATORIO_EXECUCAO_ATUALIZADO.md) — relatório atualizado de execução

---

## Convenções de Contribuição

- **Branches**: `feat/nome`, `fix/nome`, `chore/nome`
- **Commits**: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`
- Antes de abrir PR, valide `npm run lint`, `npm run test`, `npm run build` em `frontend/` e `pytest` em `backend/`.
