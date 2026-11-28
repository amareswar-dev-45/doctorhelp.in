import re
from typing import List, Dict, Any

URGENCY_ORDER = {"low": 0, "medium": 1, "high": 2, "emergency": 3}


def _max_urgency(current: str, candidate: str) -> str:
    return candidate if URGENCY_ORDER.get(candidate, 0) > URGENCY_ORDER.get(current, 0) else current


def evaluate_clinical_rules(
    symptoms_text: str,
    ocr_values: List[Dict[str, Any]],
    follow_up_answers: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Deterministic clinical safety rules engine.
    Evaluates patient-reported symptoms, follow-up answers, and OCR lab values.
    Never diagnoses; only emits triage warning flags for qualified medical review.
    """
    qa_text = " ".join(
        f"{item.get('questionText', '')} {item.get('answer', '')}"
        for item in follow_up_answers
        if not item.get("skipped")
    )
    combined = f"{symptoms_text} {qa_text}".lower()
    flags: List[Dict[str, Any]] = []

    # 1. Emergency cardiac / respiratory / neurological red flags
    if re.search(
        r"\b(chest pain|chest tightness|difficulty breathing|shortness of breath|cannot breathe|"
        r"unconscious|fainted|seizure|convulsion|severe bleeding|coughing blood|vomiting blood|"
        r"slurred speech|facial droop|one-sided weakness|stroke)\b",
        combined,
    ) or any(
        "breath" in (q.get("questionText", "").lower()) and str(q.get("answer", "")).strip().lower() == "yes"
        for q in follow_up_answers
    ):
        flags.append(
            {
                "ruleCode": "EMERGENCY_RED_FLAG_SYMPTOM",
                "title": "Critical Red-Flag Symptom Detected",
                "reason": "Patient reported potential cardiorespiratory or neurological warning symptoms requiring immediate clinical evaluation.",
                "urgencyCategory": "emergency",
            }
        )

    # 2. High fever / hyperpyrexia
    temp_match = re.search(r"\b(10[3-6](?:\.\d+)?)\s*(?:°?\s*f|fahrenheit)?\b", combined)
    if temp_match or re.search(r"\b(high fever|persistent vomiting|dehydration|blood in stool|blood in urine)\b", combined):
        flags.append(
            {
                "ruleCode": "HIGH_FEVER_OR_ACUTE_DISTRESS",
                "title": "High Fever or Acute Distress Signal",
                "reason": "Reported high temperature or acute systemic symptoms warrant prompt clinician review.",
                "urgencyCategory": "high",
            }
        )

    # 3. Prolonged symptom duration
    dur_match = re.search(r"\b(\d+)\s*(day|days|week|weeks|month|months)\b", combined)
    if dur_match:
        num = int(dur_match.group(1))
        unit = dur_match.group(2)
        if (unit.startswith("day") and num >= 5) or unit.startswith("week") or unit.startswith("month"):
            flags.append(
                {
                    "ruleCode": "PROLONGED_DURATION",
                    "title": "Prolonged Symptom Duration",
                    "reason": f"Symptoms reported for {num} {unit}; clinical evaluation recommended.",
                    "urgencyCategory": "medium",
                }
            )

    # 4. General moderate symptom flag
    if not flags and re.search(r"\b(fever|headache|cough|body ache|dizziness|nausea|rash|pain)\b", combined):
        flags.append(
            {
                "ruleCode": "STANDARD_TRIAGE_SYMPTOMS",
                "title": "Symptomatic Triage Review",
                "reason": "Patient reported active symptoms requiring routine medical review.",
                "urgencyCategory": "medium",
            }
        )

    # 5. OCR Lab Value Threshold Rules (advisory safety signals)
    for item in ocr_values:
        param = str(item.get("parameter", "")).lower()
        val_str = str(item.get("value", "")).replace(",", "")
        num_match = re.search(r"(\d+(?:\.\d+)?)", val_str)
        if not num_match:
            continue
        val = float(num_match.group(1))

        if "spo2" in param or "oxygen" in param:
            if val < 92:
                flags.append(
                    {
                        "ruleCode": "OCR_LOW_SPO2",
                        "title": f"Low Oxygen Saturation ({val}%)",
                        "reason": "OCR-extracted SpO2 is below 92%. Verify reading and prioritize urgent review.",
                        "urgencyCategory": "emergency",
                    }
                )
        elif "hemoglobin" in param or param == "hb":
            if val < 8.0:
                flags.append(
                    {
                        "ruleCode": "OCR_SEVERE_ANEMIA_SIGNAL",
                        "title": f"Low Hemoglobin Value ({val})",
                        "reason": "OCR-extracted hemoglobin is markedly low (< 8.0 g/dL). Clinical verification required.",
                        "urgencyCategory": "high",
                    }
                )
        elif "platelet" in param:
            if val < 50000:
                flags.append(
                    {
                        "ruleCode": "OCR_LOW_PLATELETS",
                        "title": f"Low Platelet Count ({val})",
                        "reason": "OCR-extracted platelet count is below 50,000. Prompt clinical review required.",
                        "urgencyCategory": "high",
                    }
                )
        elif "glucose" in param or "sugar" in param:
            if val >= 300 or val <= 55:
                flags.append(
                    {
                        "ruleCode": "OCR_ABNORMAL_GLUCOSE",
                        "title": f"Critical Blood Glucose Value ({val})",
                        "reason": "OCR-extracted blood glucose is outside safe range. Immediate clinical verification needed.",
                        "urgencyCategory": "high",
                    }
                )

    highest = "low"
    for f in flags:
        highest = _max_urgency(highest, f["urgencyCategory"])

    return {
        "flags": flags,
        "highestUrgency": highest,
        "hasEmergencyFlag": highest == "emergency",
        "engine": "python_rules_engine",
    }
