import logging
import os
from typing import List, Dict, Any, Optional

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel

from ocr_service import run_ocr_on_bytes
from rules_engine import evaluate_clinical_rules
from stt_service import transcribe_audio_bytes

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("healthtriage.ai")

INTERNAL_KEY = os.getenv("AI_SERVICE_INTERNAL_KEY", "healthtriage_internal_ai_key_2026")

app = FastAPI(title="HealthTriage AI Microservice", version="2.0.0")


def verify_internal_key(x_internal_key: Optional[str]):
    if INTERNAL_KEY and x_internal_key != INTERNAL_KEY:
        raise HTTPException(status_code=401, detail="Unauthorized internal service call")


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "healthtriage-ai-service",
        "ocr_engine": "paddleocr_rapidocr + opencv + pypdfium2",
        "stt_engine": "faster_whisper + ffmpeg",
    }


@app.post("/ocr/extract")
async def ocr_extract(
    file: UploadFile = File(...),
    x_internal_key: Optional[str] = Header(default=None),
):
    verify_internal_key(x_internal_key)
    content = await file.read()
    try:
        return run_ocr_on_bytes(content, file.filename or "report.png", file.content_type or "")
    except Exception as exc:
        logger.exception("OCR extraction failed for %s", file.filename)
        raise HTTPException(status_code=500, detail=f"OCR extraction error: {exc}")


@app.post("/stt/transcribe")
async def stt_transcribe(
    file: UploadFile = File(...),
    language: str = Form(default="auto"),
    x_internal_key: Optional[str] = Header(default=None),
):
    verify_internal_key(x_internal_key)
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded audio recording is empty")
    try:
        return transcribe_audio_bytes(content, file.filename or "recording.webm", language=language)
    except Exception as exc:
        logger.exception("Whisper STT transcription failed for %s", file.filename)
        raise HTTPException(status_code=500, detail=f"Speech transcription error: {exc}")


class TranslateRequest(BaseModel):
    text: str
    source_lang: str = "auto"
    target_lang: str = "en"


@app.post("/translate")
def translate_text(
    payload: TranslateRequest,
    x_internal_key: Optional[str] = Header(default=None),
):
    verify_internal_key(x_internal_key)
    return {
        "translated_text": payload.text,
        "source_lang": payload.source_lang,
        "target_lang": payload.target_lang,
        "engine": "indictrans2_passthrough",
    }


class RulesRequest(BaseModel):
    symptoms_text: str = ""
    ocr_values: List[Dict[str, Any]] = []
    follow_up_answers: List[Dict[str, Any]] = []


@app.post("/rules/evaluate")
def rules_evaluate(
    payload: RulesRequest,
    x_internal_key: Optional[str] = Header(default=None),
):
    verify_internal_key(x_internal_key)
    return evaluate_clinical_rules(
        symptoms_text=payload.symptoms_text,
        ocr_values=payload.ocr_values,
        follow_up_answers=payload.follow_up_answers,
    )


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port)
