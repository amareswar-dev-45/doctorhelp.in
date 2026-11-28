import logging
import os
import shutil
import subprocess
import tempfile
import wave
from typing import Any, Dict

import imageio_ffmpeg
import numpy as np
from faster_whisper import WhisperModel

logger = logging.getLogger("healthtriage.stt")

_whisper_model: WhisperModel | None = None


def get_ffmpeg_binary() -> str:
    sys_ffmpeg = shutil.which("ffmpeg")
    if sys_ffmpeg:
        return sys_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def get_whisper_model() -> WhisperModel:
    global _whisper_model
    if _whisper_model is None:
        model_size = os.getenv("WHISPER_MODEL", "base")
        cache_dir = os.getenv("WHISPER_CACHE_DIR") or None
        if cache_dir:
            os.makedirs(cache_dir, exist_ok=True)
        logger.info("Loading Faster-Whisper model: %s (cache_dir=%s)", model_size, cache_dir)
        _whisper_model = WhisperModel(
            model_size,
            device="cpu",
            compute_type="int8",
            download_root=cache_dir,
        )
    return _whisper_model


def convert_to_wav_16k(input_path: str, output_wav_path: str) -> None:
    ffmpeg_bin = get_ffmpeg_binary()
    cmd = [
        ffmpeg_bin,
        "-y",
        "-i",
        input_path,
        "-vn",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        output_wav_path,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg conversion failed: {proc.stderr[-300:]}")


def load_wav_16k_float32(wav_path: str) -> np.ndarray:
    """Read 16kHz mono PCM WAV into float32 numpy array in [-1, 1] without PyAV."""
    with wave.open(wav_path, "rb") as wf:
        frames = wf.readframes(wf.getnframes())
    audio_int16 = np.frombuffer(frames, dtype=np.int16)
    return audio_int16.astype(np.float32) / 32768.0


def transcribe_audio_bytes(audio_bytes: bytes, filename: str, language: str = "auto") -> Dict[str, Any]:
    suffix = os.path.splitext(filename or "recording.webm")[1] or ".webm"
    in_tmp = None
    wav_tmp = None

    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as f_in:
            f_in.write(audio_bytes)
            in_tmp = f_in.name

        wav_tmp = in_tmp + ".wav"
        convert_to_wav_16k(in_tmp, wav_tmp)
        audio_array = load_wav_16k_float32(wav_tmp)

        model = get_whisper_model()
        lang_arg = language if language in ("en", "hi", "or") else None
        # Note: Faster-Whisper/Whisper supports "en", "hi"; for "or" (Odia), auto-detect works best
        if lang_arg == "or":
            lang_arg = None

        segments, info = model.transcribe(
            audio_array,
            language=lang_arg,
            beam_size=5,
            vad_filter=True,
            vad_parameters=dict(min_silence_duration_ms=500),
        )
        transcript = " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()

        return {
            "engine": "faster_whisper_local",
            "transcript": transcript,
            "detectedLanguage": getattr(info, "language", language),
            "durationSeconds": round(float(getattr(info, "duration", 0.0)), 2),
        }
    finally:
        for p in (in_tmp, wav_tmp):
            if p and os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass
