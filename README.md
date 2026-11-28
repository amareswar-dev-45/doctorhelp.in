# HealthTriage AI — Multimodal Healthcare Triage Platform

A production-structured MERN + Python AI healthcare triage web application designed for patient intake, multimodal symptom capture, AI-assisted follow-up questions, rules-based safety flags, unique reference numbers & QR codes, and authorized doctor review.

> **Disclaimer:** This platform is an educational prototype for healthcare triage support. It does not diagnose diseases or prescribe treatments. All information must be reviewed by qualified medical professionals.

---

## Architecture

- **Frontend (`frontend/`)**: React 19, Vite, Tailwind CSS, React Router, Axios, Context API, Lucide React, Recharts, `html5-qrcode`.
- **Backend (`backend/`)**: Node.js, Express.js, Mongoose (MongoDB Atlas or in-memory dev fallback), JWT + bcryptjs, Zod validation, Multer private file storage, QRCode, PDFKit, Helmet & Rate Limiting.
- **Python AI Service (`ai-service/`)**: FastAPI + Uvicorn microservice connected to Express via `x-internal-key` header:
  - Deterministic Clinical Safety Rules Engine (`rules_engine.py`)
  - Medical Report OCR (`pypdf` + optional `PaddleOCR`)
  - Speech-to-Text (`openai-whisper` local when installed)
  - Multilingual Translation (`IndicTrans2` / Gemini multilingual pipeline)

---

## Quick Start (Local Development)

### 1. Backend
```bash
cd backend
cp .env.example .env   # Add your MONGODB_URI and GEMINI_API_KEY
npm install
npm run dev            # Starts on http://localhost:5000
```

### 2. Python AI Microservice
```bash
cd ai-service
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

*Optional Open-Source Model Weights (install when running on Python 3.10–3.12 with sufficient RAM/disk):*
```bash
pip install paddlepaddle paddleocr openai-whisper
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
