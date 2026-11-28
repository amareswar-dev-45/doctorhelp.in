# HealthTriage AI — Multimodal Healthcare Triage Platform

A production-structured MERN + Python AI healthcare triage web application designed for patient intake, multimodal symptom capture, AI-assisted follow-up questions, rules-based safety flags, unique reference numbers & QR codes, and authorized doctor review.

> **Disclaimer:** This platform is an educational prototype for healthcare triage support. It does not diagnose diseases or prescribe treatments. All information must be reviewed by qualified medical professionals.

---

## Architecture

- **Frontend (`frontend/`):** React 19, Vite, Tailwind CSS, React Router, Axios, Context API, Lucide React, Recharts, `html5-qrcode`.
- **Backend (`backend/`):** Node.js, Express.js, Mongoose (MongoDB Atlas / Docker MongoDB / in-memory dev fallback), JWT + bcryptjs, Zod validation, Multer private file storage, QRCode, PDFKit, Helmet & Rate Limiting.
- **Python AI Service (`ai-service/`):** FastAPI + Uvicorn microservice connected to Express via `x-internal-key`:
  - Deterministic Clinical Safety Rules Engine (`rules_engine.py`)
  - Medical Report OCR (`opencv-python-headless` + `rapidocr-onnxruntime` + `pypdf` / `pypdfium2`)
  - Speech-to-Text (`faster-whisper` + `ffmpeg`, plus optional Deepgram Nova-2 in backend)

---

## Quick Start with Docker Compose (Recommended for Evaluation)

No secret API keys are required to start the stack—if `GEMINI_API_KEY` is empty, the follow-up assistant gracefully displays `"AI API key not configured..."` and continues with manual clinical triage questions, and Docker starts a local `mongo` container automatically.

```bash
# Optional: copy .env.example to .env and add your own keys
cp .env.example .env

# Build and start Frontend (5173), Backend (5000), Python AI Service (8000), and MongoDB (27017)
docker compose up --build
```

- **Frontend UI:** `http://localhost:5173` (Nginx serves React SPA and proxies `/api/` to `backend:5000`)
- **Backend Health:** `http://localhost:5000/api/health`
- **Python AI Health:** `http://localhost:8000/health`

To stop containers:
```bash
docker compose down
```

---

## Local Development (Without Docker)

### 1. Backend
```bash
cd backend
cp .env.example .env   # Add MONGODB_URI and optional GEMINI_API_KEY
npm install
npm run dev            # Starts on http://localhost:5000
```

### 2. Python AI Microservice
```bash
cd ai-service
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

### 3. Frontend
```bash
cd frontend
npm install
npm run dev            # Starts on http://localhost:5173
```

---

## Running Tests
```bash
cd backend
npm test
```
