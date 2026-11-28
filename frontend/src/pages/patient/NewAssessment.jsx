import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Keyboard,
  Mic,
  FileText,
  Camera,
  CheckCircle2,
  Upload,
  Download,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Sparkles,
  Square,
  HelpCircle,
} from 'lucide-react';
import api from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';
import { StatusBadge } from '../../components/StatusBadge';

const MAX_FOLLOW_UP_QUESTIONS = 5;
const SESSION_STORAGE_KEY = 'ht_assessment_session_v1';

function loadSavedDraft() {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function NewAssessment() {
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const initialDraft = useRef(loadSavedDraft());

  // Unique session ID for backend conversation caching & refresh restoration
  const [sessionId] = useState(
    () => initialDraft.current?.sessionId || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );

  // Step 1..4
  const [step, setStep] = useState(() => initialDraft.current?.step || 1);
  const [activeCard, setActiveCard] = useState('text');

  // Step 1 Inputs (preserved across back navigation & page refresh)
  const [symptomsText, setSymptomsText] = useState(() => initialDraft.current?.symptomsText || '');
  const [voiceTranscript, setVoiceTranscript] = useState(() => initialDraft.current?.voiceTranscript || '');
  const [voiceLang, setVoiceLang] = useState(lang || 'en');
  const [isRecording, setIsRecording] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('Ready to record');
  const [interimText, setInterimText] = useState('');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState(null);
  const [sttLoading, setSttLoading] = useState(false);
  const [sttNotice, setSttNotice] = useState('');
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const speechRecRef = useRef(null);
  const liveFinalCapturedRef = useRef(false);
  const isRecordingRef = useRef(false);
  const abortControllerRef = useRef(null);

  // Uploaded reports & camera captures
  const [uploadedReports, setUploadedReports] = useState([]);
  const [ocrLoading, setOcrLoading] = useState(false);

  // Camera state
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  // Step 3: Conversational one-question-at-a-time AI follow-up
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [translatedSymptomsEn, setTranslatedSymptomsEn] = useState(
    () => initialDraft.current?.translatedSymptomsEn || ''
  );
  const [qaHistory, setQaHistory] = useState(() => initialDraft.current?.qaHistory || []);
  const [currentQuestion, setCurrentQuestion] = useState(() => initialDraft.current?.currentQuestion || null);
  const [currentAnswer, setCurrentAnswer] = useState('');
  const [sufficientInfo, setSufficientInfo] = useState(() => Boolean(initialDraft.current?.sufficientInfo));
  const [emergencyDetected, setEmergencyDetected] = useState(
    () => Boolean(initialDraft.current?.emergencyDetected)
  );
  const [emergencyGuidance, setEmergencyGuidance] = useState(
    () => initialDraft.current?.emergencyGuidance || ''
  );
  const [missingInformation, setMissingInformation] = useState([]);
  const [aiAvailable, setAiAvailable] = useState(true);
  const [aiFallbackNote, setAiFallbackNote] = useState('');
  const [extraPatientNotes, setExtraPatientNotes] = useState('');

  // Step 4: Final submitted assessment
  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (step < 4) {
      try {
        sessionStorage.setItem(
          SESSION_STORAGE_KEY,
          JSON.stringify({
            sessionId,
            step,
            symptomsText,
            voiceTranscript,
            translatedSymptomsEn,
            qaHistory,
            currentQuestion,
            sufficientInfo,
            emergencyDetected,
            emergencyGuidance,
          })
        );
      } catch {
        // ignore storage quota errors
      }
    }
  }, [
    sessionId,
    step,
    symptomsText,
    voiceTranscript,
    translatedSymptomsEn,
    qaHistory,
    currentQuestion,
    sufficientInfo,
    emergencyDetected,
    emergencyGuidance,
  ]);

  useEffect(() => {
    return () => {
      stopCamera();
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const inputMethodsUsed = () => {
    const methods = [];
    if (symptomsText.trim()) methods.push('text');
    if (voiceTranscript.trim()) methods.push('voice');
    if (uploadedReports.some((r) => r.sourceType === 'report_upload' || r.sourceType === 'previous_report')) {
      methods.push('report');
    }
    if (uploadedReports.some((r) => r.sourceType === 'camera_capture')) {
      methods.push('camera');
    }
    return methods;
  };

  // --- Real-Time Voice Recording (Web Speech API + MediaRecorder -> Deepgram/Whisper fallback) ---
  const getSupportedAudioMime = () => {
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
    ];
    for (const mime of candidates) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(mime)) {
        return mime;
      }
    }
    return '';
  };

  const appendRecognizedText = (chunk) => {
    const clean = chunk.trim();
    if (!clean) return;
    setVoiceTranscript((prev) => (prev ? `${prev} ${clean}` : clean));
    setSymptomsText((prev) => (prev ? `${prev} ${clean}` : clean));
  };

  const startRecording = async () => {
    setError('');
    setSttNotice('');
    setInterimText('');
    liveFinalCapturedRef.current = false;

    if (audioPreviewUrl) {
      URL.revokeObjectURL(audioPreviewUrl);
      setAudioPreviewUrl(null);
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const hasSpeechRec = Boolean(SpeechRec);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const mimeType = getSupportedAudioMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach((tr) => tr.stop());
        const finalType = mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: finalType });
        if (blob.size > 0) {
          const preview = URL.createObjectURL(blob);
          setAudioPreviewUrl(preview);
        }

        // If browser live speech recognition did not produce final text, fall back to backend Deepgram/Whisper
        if (!liveFinalCapturedRef.current) {
          if (blob.size === 0) {
            setVoiceStatus('Speech recognition unavailable');
            setSttNotice('No audio was captured. Please speak closer to the microphone or type below.');
            return;
          }
          setVoiceStatus('Converting speech to text...');
          await sendAudioToBackendSTT(blob, finalType);
        } else {
          setVoiceStatus('Transcription completed');
        }
      };

      mediaRecorderRef.current = recorder;
      setRecordSeconds(0);
      recorder.start(500);
      isRecordingRef.current = true;
      setIsRecording(true);
      setVoiceStatus('Listening...');
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);

      // Start low-latency live browser Web Speech API if supported
      if (hasSpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = voiceLang === 'hi' ? 'hi-IN' : voiceLang === 'or' ? 'or-IN' : 'en-IN';

          rec.onresult = (event) => {
            let interim = '';
            let finalBatch = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
              const transcript = event.results[i][0]?.transcript || '';
              if (event.results[i].isFinal) {
                finalBatch += (finalBatch ? ' ' : '') + transcript.trim();
              } else {
                interim += (interim ? ' ' : '') + transcript.trim();
              }
            }
            setInterimText(interim);
            if (finalBatch) {
              liveFinalCapturedRef.current = true;
              appendRecognizedText(finalBatch);
            }
          };

          rec.onerror = (ev) => {
            if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
              setVoiceStatus('Microphone permission denied');
            } else if (ev.error === 'language-not-supported') {
              setSttNotice('Browser live speech unavailable for this language; using backend transcription when stopped.');
            }
          };

          rec.onend = () => {
            setInterimText('');
            if (isRecordingRef.current) {
              try {
                rec.start();
              } catch {
                // ignore restart race
              }
            }
          };

          rec.start();
          speechRecRef.current = rec;
        } catch {
          setSttNotice('Using audio capture with backend speech transcription.');
        }
      } else {
        setSttNotice('Live browser speech recognition unavailable; audio will be transcribed when you stop.');
      }
    } catch {
      setVoiceStatus('Microphone permission denied');
      setError('Microphone permission denied or unavailable. Please allow microphone access or type your symptoms.');
    }
  };

  const stopRecording = () => {
    isRecordingRef.current = false;
    setIsRecording(false);
    setInterimText('');
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (mediaRecorderRef.current) {
      try {
        if (mediaRecorderRef.current.state === 'recording') {
          mediaRecorderRef.current.requestData();
        }
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
  };

  const sendAudioToBackendSTT = async (blob, mimeType = 'audio/webm') => {
    setSttLoading(true);
    try {
      const ext = mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mp4') ? 'm4a' : 'webm';
      const formData = new FormData();
      formData.append('audio', blob, `recording.${ext}`);
      formData.append('language', voiceLang);
      const res = await api.post('/assessments/transcribe', formData, { timeout: 60000 });
      if (res.data.transcript) {
        appendRecognizedText(res.data.transcript);
        setVoiceStatus('Transcription completed');
      } else {
        setVoiceStatus('Speech recognition unavailable');
        setSttNotice(
          res.data.error ||
            'No speech was detected in the recording. Please try again or type your symptoms below.'
        );
      }
    } catch {
      setVoiceStatus('Speech recognition unavailable');
      setSttNotice(
        'Automatic voice transcription was unavailable. Please type or edit your symptoms below.'
      );
    } finally {
      setSttLoading(false);
    }
  };

  const formatDuration = (secs) => {
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  // --- File Upload / OCR ---
  const handleFileUpload = async (file, sourceType) => {
    if (!file) return;
    setError('');
    setOcrLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('sourceType', sourceType);
      const res = await api.post('/assessments/upload-report', formData);
      const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
      setUploadedReports((prev) => [...prev, { ...res.data, previewUrl }]);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not upload the selected file. Please try again.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleSaveVerifiedOcr = async (ocrResultId, verifiedText) => {
    setUploadedReports((prev) =>
      prev.map((r) => (r.ocrResultId === ocrResultId ? { ...r, verifiedText } : r))
    );
    try {
      await api.patch(`/assessments/ocr/${ocrResultId}/verify`, { verifiedText });
    } catch {
      // non-blocking
    }
  };

  // --- Camera Capture ---
  const startCamera = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 50);
    } catch {
      setError('Camera access is unavailable. You can select an image file instead.');
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    canvas.getContext('2d').drawImage(videoRef.current, 0, 0);
    canvas.toBlob(async (blob) => {
      if (blob) {
        const file = new File([blob], `capture-${Date.now()}.png`, { type: 'image/png' });
        stopCamera();
        await handleFileUpload(file, 'camera_capture');
      }
    }, 'image/png');
  };

  // --- Navigation & Conversational AI Follow-up ---
  const handleStep1Continue = () => {
    setError('');
    const methods = inputMethodsUsed();
    if (methods.length === 0) {
      setError('Please provide at least one symptom description, voice recording, medical report, or image.');
      return;
    }
    setStep(2);
  };

  const fetchNextQuestion = async (updatedHistory) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setQuestionsLoading(true);
    setError('');
    try {
      const res = await api.post(
        '/assessments/follow-up/next',
        {
          sessionId,
          symptomsText,
          voiceTranscript,
          voiceLanguage: voiceLang,
          preferredLanguage: lang,
          medicalReportIds: uploadedReports.map((r) => r.medicalReportId),
          history: updatedHistory,
          maxQuestions: MAX_FOLLOW_UP_QUESTIONS,
        },
        { signal: controller.signal }
      );

      setTranslatedSymptomsEn(res.data.translatedSymptomsEn || '');
      setEmergencyDetected(Boolean(res.data.emergencyDetected));
      setEmergencyGuidance(res.data.emergencyGuidance || '');
      setMissingInformation(res.data.missingInformation || []);
      setAiAvailable(res.data.aiAvailable !== false);
      setAiFallbackNote(res.data.errorMessage || '');

      if (res.data.nextQuestion && !res.data.sufficientInformation) {
        setCurrentQuestion(res.data.nextQuestion);
        setCurrentAnswer('');
        setSufficientInfo(false);
      } else {
        setCurrentQuestion(null);
        setSufficientInfo(true);
      }
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
      const payload = err.response?.data || {};
      if (payload.emergencyDetected) {
        setEmergencyDetected(true);
        setEmergencyGuidance(payload.emergencyGuidance || '');
      }
      setAiAvailable(false);
      setAiFallbackNote(
        payload.errorMessage ||
          'Could not reach the AI follow-up assistant. Please click Retry or proceed to generate your report.'
      );
      setCurrentQuestion(null);
      setSufficientInfo(true);
    } finally {
      setQuestionsLoading(false);
    }
  };

  const startFollowUpStep = async () => {
    setStep(3);
    setQaHistory([]);
    setCurrentQuestion(null);
    setCurrentAnswer('');
    setSufficientInfo(false);
    await fetchNextQuestion([]);
  };

  const handleAnswerOrSkip = async (skipped = false) => {
    if (!currentQuestion) return;
    if (!skipped && !currentAnswer.trim()) {
      setError('Please select or enter an answer, or click Skip.');
      return;
    }

    const entry = {
      questionId: currentQuestion.questionId,
      question: currentQuestion.question,
      reason_for_asking: currentQuestion.reason_for_asking || '',
      answer_type: currentQuestion.answer_type || 'yes_no_unsure',
      options: currentQuestion.options || [],
      answer: skipped ? '' : currentAnswer.trim(),
      skipped,
    };

    const nextHistory = [...qaHistory, entry];
    setQaHistory(nextHistory);
    setCurrentQuestion(null);
    setCurrentAnswer('');
    await fetchNextQuestion(nextHistory);
  };

  const handleGenerateFinalReport = async () => {
    setError('');
    setSubmitting(true);
    try {
      const combinedText = extraPatientNotes.trim()
        ? `${symptomsText}\nAdditional notes: ${extraPatientNotes.trim()}`.trim()
        : symptomsText;

      const formattedQuestions = qaHistory.map((q) => ({
        questionId: q.questionId,
        questionText: q.question,
        questionType: q.answer_type || 'yes_no_unsure',
        options: q.options || [],
        answer: q.answer || '',
        skipped: Boolean(q.skipped),
        rationale: q.reason_for_asking || '',
      }));

      const res = await api.post('/assessments/submit', {
        sessionId,
        inputMethodsUsed: inputMethodsUsed(),
        symptomsText: combinedText,
        voiceTranscript,
        voiceLanguage: voiceLang,
        translatedSymptomsEn,
        preferredLanguage: lang,
        medicalReportIds: uploadedReports.map((r) => r.medicalReportId),
        followUpQuestions: formattedQuestions,
        missingInformation,
      });
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      setSubmittedResult(res.data);
      setStep(4);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to generate triage report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!submittedResult?.assessment?._id) return;
    const res = await api.get(`/patient/reports/${submittedResult.assessment._id}/pdf`, {
      responseType: 'blob',
    });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${submittedResult.assessment.referenceNumber}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const stepLabels = ['Input', 'Report', 'Questions', 'Generate'];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-8 space-y-6">
      {/* Top Bar: Back + 4-Step Stepper */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <button
          type="button"
          onClick={() => {
            if (step === 1) navigate('/patient');
            else if (step < 4) setStep(step - 1);
            else navigate('/patient');
          }}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900 self-start"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{step === 4 ? 'Dashboard' : 'Back'}</span>
        </button>

        <div className="flex items-center gap-2 sm:gap-4 overflow-x-auto">
          {stepLabels.map((label, idx) => {
            const num = idx + 1;
            const active = step === num;
            const done = step > num;
            return (
              <div key={label} className="flex items-center gap-2 shrink-0">
                <div
                  className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center ${
                    done
                      ? 'bg-emerald-500 text-white'
                      : active
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {done ? '✓' : num}
                </div>
                <span
                  className={`text-xs sm:text-sm font-semibold ${
                    active ? 'text-blue-700' : done ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  {label}
                </span>
                {idx < 3 && <div className="w-4 sm:w-8 h-0.5 bg-slate-200" />}
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* STEP 1: FOUR INPUT METHODS (2x2 GRID) */}
      {step === 1 && (
        <div className="space-y-6">
          <div className="text-center">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t('howDescribe')}</h1>
            <p className="text-sm text-slate-500 mt-1">
              Use any one method or combine multiple methods. Selected inputs are highlighted.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setActiveCard('text')}
              className={`text-left p-5 rounded-2xl border-2 transition flex items-start gap-4 ${
                activeCard === 'text'
                  ? 'border-blue-600 bg-blue-50/50 shadow-xs'
                  : symptomsText.trim()
                    ? 'border-emerald-400 bg-emerald-50/30'
                    : 'border-slate-200 hover:border-blue-300 bg-white'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                <Keyboard className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900">{t('describeSymptoms')}</h3>
                  {symptomsText.trim() && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      Added
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">Type your symptoms here...</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveCard('voice')}
              className={`text-left p-5 rounded-2xl border-2 transition flex items-start gap-4 ${
                activeCard === 'voice'
                  ? 'border-blue-600 bg-blue-50/50 shadow-xs'
                  : voiceTranscript.trim()
                    ? 'border-emerald-400 bg-emerald-50/30'
                    : 'border-slate-200 hover:border-blue-300 bg-white'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-teal-100 text-teal-600 flex items-center justify-center shrink-0">
                <Mic className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900">{t('speakSymptoms')}</h3>
                  {voiceTranscript.trim() && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      Recorded
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">Record your voice (Hindi, English, Odia)</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveCard('report')}
              className={`text-left p-5 rounded-2xl border-2 transition flex items-start gap-4 ${
                activeCard === 'report'
                  ? 'border-blue-600 bg-blue-50/50 shadow-xs'
                  : uploadedReports.some((r) => r.sourceType === 'report_upload')
                    ? 'border-emerald-400 bg-emerald-50/30'
                    : 'border-slate-200 hover:border-blue-300 bg-white'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center shrink-0">
                <FileText className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900">{t('uploadReport')}</h3>
                  {uploadedReports.some((r) => r.sourceType === 'report_upload') && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      Uploaded
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">PDF, JPG, PNG — text extraction</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveCard('camera')}
              className={`text-left p-5 rounded-2xl border-2 transition flex items-start gap-4 ${
                activeCard === 'camera'
                  ? 'border-blue-600 bg-blue-50/50 shadow-xs'
                  : uploadedReports.some((r) => r.sourceType === 'camera_capture')
                    ? 'border-emerald-400 bg-emerald-50/30'
                    : 'border-slate-200 hover:border-blue-300 bg-white'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                <Camera className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900">{t('captureImage')}</h3>
                  {uploadedReports.some((r) => r.sourceType === 'camera_capture') && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      Captured
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">Take a photo or upload image</p>
              </div>
            </button>
          </div>

          {/* Active Card Workspace */}
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            {activeCard === 'text' && (
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  Describe Your Symptoms
                </label>
                <textarea
                  rows={4}
                  value={symptomsText}
                  onChange={(e) => setSymptomsText(e.target.value)}
                  placeholder="Example: I have had a fever for three days and headache since yesterday."
                  className="w-full p-3.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            {activeCard === 'voice' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-800">Voice Symptom Recorder</h4>
                    <p className="text-xs text-slate-500">
                      Select your spoken language, record your symptoms, and review or edit the text.
                    </p>
                  </div>
                  <select
                    value={voiceLang}
                    onChange={(e) => setVoiceLang(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="en">English</option>
                    <option value="hi">Hindi (हिन्दी)</option>
                    <option value="or">Odia (ଓଡ଼ିଆ)</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {!isRecording ? (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition"
                    >
                      <Mic className="w-4 h-4" />
                      <span>Start Recording</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold animate-pulse"
                    >
                      <Square className="w-4 h-4" />
                      <span>Stop Recording ({formatDuration(recordSeconds)})</span>
                    </button>
                  )}
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${
                      isRecording
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : sttLoading
                          ? 'bg-sky-50 text-sky-700 border-sky-200'
                          : voiceStatus === 'Transcription completed'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {isRecording && <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />}
                    {sttLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {voiceStatus}
                  </span>
                </div>

                {interimText && (
                  <p className="text-xs italic text-teal-700 bg-teal-50/70 border border-teal-200 rounded-lg px-3 py-2">
                    Live: {interimText}
                  </p>
                )}

                {audioPreviewUrl && !isRecording && (
                  <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-600">
                      Recorded Audio Playback ({formatDuration(recordSeconds)})
                    </p>
                    <audio controls src={audioPreviewUrl} className="w-full h-9" />
                  </div>
                )}

                {sttNotice && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    {sttNotice}
                  </p>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Transcribed Symptoms (Editable)
                  </label>
                  <textarea
                    rows={3}
                    value={voiceTranscript}
                    onChange={(e) => setVoiceTranscript(e.target.value)}
                    placeholder="Your spoken symptoms will appear here. You can edit or type directly."
                    className="w-full p-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
              </div>
            )}

            {activeCard === 'report' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-800">Upload Medical Report (PDF, JPG, PNG)</h4>
                    <p className="text-xs text-slate-500">
                      Extracted text can be reviewed and corrected below.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>{ocrLoading ? 'Processing...' : 'Choose File'}</span>
                    <input
                      type="file"
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => handleFileUpload(e.target.files?.[0], 'report_upload')}
                    />
                  </label>
                </div>
              </div>
            )}

            {activeCard === 'camera' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-800">Capture Image or Upload Photo</h4>
                    <p className="text-xs text-slate-500">
                      Readable document information is extracted where available. Images are never used as a definitive diagnosis.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!cameraOpen ? (
                      <button
                        type="button"
                        onClick={startCamera}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                      >
                        <Camera className="w-4 h-4" />
                        <span>Open Camera</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
                      >
                        Close Camera
                      </button>
                    )}
                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-semibold cursor-pointer">
                      <Upload className="w-4 h-4" />
                      <span>Select Image</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleFileUpload(e.target.files?.[0], 'camera_capture')}
                      />
                    </label>
                  </div>
                </div>

                {cameraOpen && (
                  <div className="space-y-3">
                    <video ref={videoRef} autoPlay playsInline className="w-full max-w-md rounded-xl border border-slate-300" />
                    <button
                      type="button"
                      onClick={capturePhoto}
                      className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold"
                    >
                      Capture Photo
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Uploaded Reports Verification List */}
            {uploadedReports.length > 0 && (
              <div className="space-y-3 pt-3 border-t border-slate-200">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Uploaded Documents &amp; Text Verification ({uploadedReports.length})
                </h4>
                {uploadedReports.map((r) => (
                  <div key={r.medicalReportId} className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-800">{r.originalFilename}</span>
                      <span className="text-xs text-emerald-700 font-medium">
                        {r.rawText ? 'Text Extracted' : 'Needs Manual Review'}
                      </span>
                    </div>
                    {r.previewUrl && (
                      <img src={r.previewUrl} alt={r.originalFilename} className="max-h-40 rounded-lg border border-slate-200" />
                    )}
                    {r.uncertaintyNotes && (
                      <p className="text-xs text-amber-800 bg-amber-50 p-2 rounded-lg">{r.uncertaintyNotes}</p>
                    )}
                    <textarea
                      rows={3}
                      value={r.verifiedText}
                      onChange={(e) => handleSaveVerifiedOcr(r.ocrResultId, e.target.value)}
                      placeholder="Review or type key values from this report..."
                      className="w-full p-2.5 rounded-lg border border-slate-200 text-xs font-mono"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleStep1Continue}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition"
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: OPTIONAL MEDICAL REPORT STEP */}
      {step === 2 && (
        <div className="max-w-2xl mx-auto text-center space-y-6 py-4">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t('prevReportsHeading')}</h1>
          <p className="text-sm text-slate-500">
            {uploadedReports.length > 0
              ? `You already uploaded ${uploadedReports.length} report(s). You may add another previous report or continue to questions.`
              : 'This step is completely optional. Upload any lab test, prescription, or discharge summary if available.'}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <label className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer shadow-xs">
              <FileText className="w-4 h-4" />
              <span>{ocrLoading ? 'Processing...' : 'Upload PDF'}</span>
              <input
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0], 'previous_report')}
              />
            </label>

            <label className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold cursor-pointer shadow-xs">
              <Camera className="w-4 h-4" />
              <span>{ocrLoading ? 'Processing...' : 'Upload Image'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0], 'previous_report')}
              />
            </label>
          </div>

          {uploadedReports.length > 0 && (
            <div className="text-left space-y-3 pt-2">
              {uploadedReports.map((r) => (
                <div key={r.medicalReportId} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-800">{r.originalFilename}</span>
                    <span className="text-xs text-emerald-700 font-medium">Attached</span>
                  </div>
                  <textarea
                    rows={2}
                    value={r.verifiedText}
                    onChange={(e) => handleSaveVerifiedOcr(r.ocrResultId, e.target.value)}
                    placeholder="Verify or type key details from this report..."
                    className="w-full p-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="pt-4 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={startFollowUpStep}
              className="text-sm font-semibold text-blue-600 hover:underline px-4 py-2"
            >
              {uploadedReports.length > 0 ? 'Continue to Questions →' : t('skipForNow')}
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: CONVERSATIONAL DYNAMIC AI FOLLOW-UP QUESTIONS (ONE AT A TIME) */}
      {step === 3 && (
        <div className="max-w-2xl mx-auto space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-blue-600">
                Step 3 of 4 - {t('additionalQuestions')}
              </span>
              <h1 className="text-xl font-bold text-slate-900 mt-1">
                Personalized Follow-Up Questions
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Questions adapt based on your symptoms and answers ({qaHistory.length} of {MAX_FOLLOW_UP_QUESTIONS} asked).
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs bg-sky-50 text-sky-700 border border-sky-200 px-2.5 py-1 rounded-full">
              <Sparkles className="w-3.5 h-3.5" />
              {aiAvailable ? 'Gemini Dynamic Triage' : 'Direct Submission'}
            </span>
          </div>

          {/* Immediate Emergency Warning Banner */}
          {emergencyDetected && (
            <div className="p-4 rounded-2xl bg-red-50 border-2 border-red-300 text-red-900 flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-bold">Urgent Medical Attention Recommended</p>
                <p className="text-xs leading-relaxed">
                  {emergencyGuidance ||
                    'Your symptoms may indicate an urgent condition. Please seek immediate emergency medical care or visit the nearest emergency department. Your case will be flagged for urgent doctor review.'}
                </p>
              </div>
            </div>
          )}

          {/* Previous Q&A Conversational Thread */}
          {qaHistory.length > 0 && (
            <div className="space-y-2.5">
              {qaHistory.map((item, idx) => (
                <div key={item.questionId || idx} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm">
                  <p className="font-medium text-slate-800">
                    {idx + 1}. {item.question}
                  </p>
                  <p className="text-xs font-semibold text-blue-700 mt-1">
                    Your answer: {item.skipped ? 'Skipped' : item.answer}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Current Active Question or Loading or Sufficient Info */}
          {questionsLoading ? (
            <div className="py-10 flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/50">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
              <p className="text-sm text-slate-600">Analyzing your details for the next relevant question...</p>
            </div>
          ) : currentQuestion ? (
            <div className="p-5 rounded-2xl border-2 border-blue-200 bg-blue-50/30 space-y-4">
              <div className="space-y-1">
                <span className="text-xs font-bold text-blue-700 uppercase">
                  Question {qaHistory.length + 1} of {MAX_FOLLOW_UP_QUESTIONS}
                </span>
                <p className="text-base font-bold text-slate-900">{currentQuestion.question}</p>
                {currentQuestion.reason_for_asking && (
                  <p className="text-xs text-slate-500 flex items-center gap-1">
                    <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                    {currentQuestion.reason_for_asking}
                  </p>
                )}
              </div>

              {currentQuestion.answer_type === 'text' ? (
                <input
                  type="text"
                  value={currentAnswer}
                  onChange={(e) => setCurrentAnswer(e.target.value)}
                  placeholder="Type your answer..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              ) : (
                <div className="flex flex-wrap gap-2.5">
                  {(currentQuestion.options?.length
                    ? currentQuestion.options
                    : ['Yes', 'No', 'Not Sure']
                  ).map((opt) => (
                    <label
                      key={opt}
                      className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm cursor-pointer transition ${
                        currentAnswer === opt
                          ? 'border-blue-600 bg-blue-600 text-white font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="current_q"
                        checked={currentAnswer === opt}
                        onChange={() => setCurrentAnswer(opt)}
                        className="sr-only"
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={questionsLoading}
                  onClick={() => handleAnswerOrSkip(true)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
                >
                  Skip Question
                </button>
                <button
                  type="button"
                  disabled={questionsLoading}
                  onClick={() => handleAnswerOrSkip(false)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  <span>Next</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="p-5 rounded-2xl border border-emerald-200 bg-emerald-50/50 space-y-3">
              {aiFallbackNote ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-sm text-amber-800">{aiFallbackNote}</p>
                  <button
                    type="button"
                    onClick={() => fetchNextQuestion(qaHistory)}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 self-start"
                  >
                    Retry AI Follow-Up
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-emerald-800 text-sm font-semibold">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span>All necessary triage details have been collected.</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Anything else you would like the doctor to know? (Optional)
                </label>
                <textarea
                  rows={2}
                  value={extraPatientNotes}
                  onChange={(e) => setExtraPatientNotes(e.target.value)}
                  placeholder="Optional additional notes..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-sm"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              ← Back
            </button>
            {(sufficientInfo || emergencyDetected || !aiAvailable) && !questionsLoading && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleGenerateFinalReport}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generating Report...</span>
                  </>
                ) : (
                  <>
                    <span>{t('generateReport')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* STEP 4: FINAL SUCCESS SCREEN + QR CODE + REFERENCE NUMBER */}
      {step === 4 && submittedResult && (
        <div className="max-w-xl mx-auto text-center space-y-6 py-4">
          <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-slate-900">{t('successTitle')}</h1>
            <p className="text-sm text-slate-600 mt-1">
              Reference Number:{' '}
              <span className="font-mono font-bold text-slate-900">
                {submittedResult.assessment.referenceNumber}
              </span>
            </p>
          </div>

          <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-center gap-6 text-left">
            {submittedResult.assessment.qrCodeDataUrl && (
              <img
                src={submittedResult.assessment.qrCodeDataUrl}
                alt="Assessment QR Code"
                className="w-40 h-40 rounded-xl border border-slate-200 bg-white p-2 shrink-0"
              />
            )}
            <div className="space-y-2.5 text-sm">
              <p className="font-semibold text-slate-800">
                Scan this QR code to view your report or share the reference number with an authorized doctor.
              </p>
              <p className="text-xs text-slate-500">
                Submitted On:{' '}
                <span className="font-medium text-slate-700">
                  {new Date(submittedResult.assessment.submittedAt).toLocaleString()}
                </span>
              </p>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Status:</span>
                <StatusBadge status={submittedResult.assessment.status} />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs"
            >
              <Download className="w-4 h-4" />
              <span>{t('downloadPdf')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(`/patient/reports/${submittedResult.assessment._id}`)}
              className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
            >
              View Full Report
            </button>
            <button
              type="button"
              onClick={() => navigate('/patient')}
              className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
            >
              {t('backToDashboard')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
