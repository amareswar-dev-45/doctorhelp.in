import io
import logging
import re
from typing import Any, Dict, List, Tuple

import cv2
import numpy as np
import pypdfium2 as pdfium
from pypdf import PdfReader
from rapidocr_onnxruntime import RapidOCR

logger = logging.getLogger("healthtriage.ocr")

_ocr_engine: RapidOCR | None = None


def get_ocr_engine() -> RapidOCR:
    global _ocr_engine
    if _ocr_engine is None:
        _ocr_engine = RapidOCR()
    return _ocr_engine


def _deskew_image(gray: np.ndarray) -> np.ndarray:
    """Estimate small skew angle and rotate image upright if skewed."""
    try:
        inv = cv2.bitwise_not(gray)
        thresh = cv2.threshold(inv, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)[1]
        coords = np.column_stack(np.where(thresh > 0))
        if len(coords) < 50:
            return gray
        angle = cv2.minAreaRect(coords)[-1]
        if angle < -45:
            angle = -(90 + angle)
        else:
            angle = -angle
        if abs(angle) < 0.8 or abs(angle) > 25:
            return gray
        (h, w) = gray.shape[:2]
        center = (w // 2, h // 2)
        M = cv2.getRotationMatrix2D(center, angle, 1.0)
        return cv2.warpAffine(gray, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    except Exception:
        return gray


def preprocess_medical_image(image_bytes: bytes) -> np.ndarray:
    """
    Apply medical document preprocessing:
    - Decode & upscale small images
    - Grayscale conversion
    - Noise removal
    - Contrast enhancement (CLAHE)
    - Sharpening
    - Deskew / rotation correction
    """
    arr = np.frombuffer(image_bytes, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Unable to decode uploaded image file")

    h, w = img.shape[:2]
    if max(h, w) < 1200:
        scale = 1200.0 / max(h, w)
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    denoised = cv2.fastNlMeansDenoising(gray, None, h=8, templateWindowSize=7, searchWindowSize=21)

    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(denoised)

    # Unsharp masking for blurred text
    gaussian = cv2.GaussianBlur(enhanced, (0, 0), 2.0)
    sharpened = cv2.addWeighted(enhanced, 1.45, gaussian, -0.45, 0)

    deskewed = _deskew_image(sharpened)
    return cv2.cvtColor(deskewed, cv2.COLOR_GRAY2BGR)


def _run_rapidocr_on_bgr(bgr_img: np.ndarray) -> Tuple[str, float]:
    engine = get_ocr_engine()
    result, _ = engine(bgr_img)
    if not result:
        return "", 0.0

    lines: List[str] = []
    confs: List[float] = []
    for item in result:
        if len(item) >= 3:
            text = str(item[1]).strip()
            conf = float(item[2])
            if text:
                lines.append(text)
                confs.append(conf)

    avg_conf = sum(confs) / len(confs) if confs else 0.0
    return "\n".join(lines), avg_conf


def extract_medical_entities(raw_text: str) -> List[Dict[str, Any]]:
    """
    Extract structured medical details & lab values while preserving units and reference ranges.
    Never invents missing values.
    """
    values: List[Dict[str, Any]] = []
    seen = set()

    # 1. Explicit key clinical patterns (works even on single-line or multi-column OCR)
    clinical_patterns = [
        ("Patient Name", r"(?:patient\s*name|name)\s*[:\-]\s*([A-Za-z][A-Za-z\s\.]{1,40})", ""),
        ("Age", r"\bage\s*[:\-]\s*(\d{1,3})\s*(years?|yrs?|y)?", "years"),
        ("Hemoglobin", r"(?:hemoglobin|haemoglobin|hb)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(g/dl|gm/dl|g%|mg/dl)?", "g/dL"),
        ("WBC", r"(?:wbc|total\s*leukocyte\s*count|tlc)\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)\s*(/cumm|cells/cumm|/uL|10\^3/uL|k/uL)?", "/cumm"),
        ("Platelet Count", r"(?:platelets?|platelet\s*count|plt)\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)\s*(/cumm|lakh/cumm|10\^3/uL|k/uL)?", "/cumm"),
        ("Blood Glucose", r"(?:blood\s*glucose|blood\s*sugar|fasting\s*glucose|random\s*blood\s*sugar|rbs|fbs|glucose)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mg/dl|mmol/l)?", "mg/dL"),
        ("Blood Pressure", r"(?:blood\s*pressure|bp)\s*[:\-]?\s*(\d{2,3}\s*/\s*\d{2,3})\s*(mmhg)?", "mmHg"),
    ]

    for label, pat, default_unit in clinical_patterns:
        m = re.search(pat, raw_text, flags=re.IGNORECASE)
        if m:
            val = m.group(1).strip()
            unit = (m.group(2) or default_unit or "").strip() if m.lastindex and m.lastindex >= 2 else default_unit
            key = f"{label}:{val}"
            if key not in seen:
                seen.add(key)
                values.append(
                    {
                        "parameter": label,
                        "value": val,
                        "unit": unit,
                        "referenceRange": "",
                        "rawLine": m.group(0).strip(),
                        "confidence": 0.9,
                    }
                )

    # 2. General line-by-line Parameter: Value Unit (Ref Range)
    line_pattern = re.compile(
        r"^([A-Za-z][A-Za-z0-9\s/\-\(\)]{2,35}?)\s*[:\-]\s*([0-9]+(?:[.,][0-9]+)?(?:\s*/\s*[0-9]+)?)\s*([a-zA-Z/%µμ\^0-9/]+)?(.*)$"
    )
    for line in raw_text.splitlines():
        line_clean = line.strip()
        if not line_clean:
            continue
        m = line_pattern.match(line_clean)
        if m:
            param = m.group(1).strip()
            val = m.group(2).strip()
            unit = (m.group(3) or "").strip()
            ref_range = (m.group(4) or "").strip()
            key = f"{param.lower()}:{val}"
            if key not in seen:
                seen.add(key)
                values.append(
                    {
                        "parameter": param,
                        "value": val,
                        "unit": unit,
                        "referenceRange": ref_range,
                        "rawLine": line_clean,
                        "confidence": 0.85,
                    }
                )

    return values


def run_ocr_on_bytes(file_bytes: bytes, filename: str, content_type: str = "") -> Dict[str, Any]:
    fname = (filename or "").lower()
    is_pdf = fname.endswith(".pdf") or content_type == "application/pdf"

    if is_pdf:
        reader = PdfReader(io.BytesIO(file_bytes))
        pages_text = [(page.extract_text() or "").strip() for page in reader.pages]
        raw_text = "\n".join([t for t in pages_text if t]).strip()

        if raw_text:
            return {
                "engine": "pypdf_text",
                "rawText": raw_text,
                "extractedValues": extract_medical_entities(raw_text),
                "uncertaintyNotes": "",
            }

        # Scanned PDF fallback: render pages with pypdfium2 and run RapidOCR
        pdf = pdfium.PdfDocument(file_bytes)
        ocr_pages: List[str] = []
        confs: List[float] = []
        for idx in range(min(len(pdf), 5)):
            page = pdf[idx]
            bitmap = page.render(scale=2.0)
            pil_img = bitmap.to_pil()
            buf = io.BytesIO()
            pil_img.save(buf, format="PNG")
            preprocessed = preprocess_medical_image(buf.getvalue())
            txt, conf = _run_rapidocr_on_bgr(preprocessed)
            if txt:
                ocr_pages.append(txt)
                confs.append(conf)

        combined_text = "\n\n".join(ocr_pages).strip()
        avg_conf = sum(confs) / len(confs) if confs else 0.0
        uncertainty = ""
        if not combined_text:
            uncertainty = "No readable text was detected in this scanned PDF. Please enter key details manually."
        elif avg_conf < 0.72:
            uncertainty = "Some scanned PDF text had lower OCR confidence. Please verify the extracted values."

        return {
            "engine": "paddleocr_rapidocr_pdf",
            "rawText": combined_text,
            "extractedValues": extract_medical_entities(combined_text),
            "uncertaintyNotes": uncertainty,
        }

    # Image file (JPG, JPEG, PNG, WEBP)
    preprocessed = preprocess_medical_image(file_bytes)
    text, avg_conf = _run_rapidocr_on_bgr(preprocessed)

    # Try 90/180/270 rotations if initial orientation yields very little text
    if len(text) < 15:
        best_text, best_conf = text, avg_conf
        for rot in (cv2.ROTATE_90_CLOCKWISE, cv2.ROTATE_180, cv2.ROTATE_90_COUNTERCLOCKWISE):
            rotated = cv2.rotate(preprocessed, rot)
            cand_text, cand_conf = _run_rapidocr_on_bgr(rotated)
            if len(cand_text) > len(best_text):
                best_text, best_conf = cand_text, cand_conf
        text, avg_conf = best_text, best_conf

    uncertainty = ""
    if not text:
        uncertainty = "No readable text was detected in this image. Please verify or enter the key details below."
    elif avg_conf < 0.72:
        uncertainty = "Image quality or blur reduced OCR confidence. Please verify the extracted values below."

    return {
        "engine": "paddleocr_rapidocr",
        "rawText": text,
        "extractedValues": extract_medical_entities(text),
        "uncertaintyNotes": uncertainty,
    }
