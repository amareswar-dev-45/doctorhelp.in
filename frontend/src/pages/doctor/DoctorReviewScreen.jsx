import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Download,
  FileText,
  Sparkles,
  Stethoscope,
  Send,
} from 'lucide-react';
import api from '../../api/client';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge';

export default function DoctorReviewScreen() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('ai_summary'); // 'ai_summary' | 'risk_flags'

  // Doctor action states
  const [doctorNotes, setDoctorNotes] = useState('');
  const [editedSummary, setEditedSummary] = useState('');
  const [requestInfoMsg, setRequestInfoMsg] = useState('');
  const [showReferralModal, setShowReferralModal] = useState(false);
  const [refSpecialty, setRefSpecialty] = useState('');
  const [refFacility, setRefFacility] = useState('');
  const [refUrgency, setRefUrgency] = useState('urgent');
  const [refSummary, setRefSummary] = useState('');

  // Flag decision state
  const [flagReasons, setFlagReasons] = useState({});
  const [actionBusy, setActionBusy] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');

  const loadAssessment = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/doctor/assessments/${id}`);
      setData(res.data);
      setEditedSummary(res.data.aiSummary?.doctorEditedSummary || res.data.aiSummary?.clinicalStaffSummary || '');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAssessment();
  }, [id]);

  const submitReviewAction = async (action, extra = {}) => {
    setActionBusy(true);
    setFeedbackMsg('');
    try {
      const res = await api.post(`/doctor/assessments/${id}/review`, {
        action,
        notes: doctorNotes,
        editedSummary: action === 'edited_summary' ? editedSummary : undefined,
        requestedInfoMessage: action === 'requested_info' ? requestInfoMsg : undefined,
        ...extra,
      });
      setData(res.data);
      setDoctorNotes('');
      setRequestInfoMsg('');
      setShowReferralModal(false);
      setFeedbackMsg(`Action "${action.replace('_', ' ')}" recorded successfully.`);
    } catch (err) {
      setFeedbackMsg(err.response?.data?.error || 'Failed to record action.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleFlagDecision = async (flagId, decision) => {
    const reason = (flagReasons[flagId] || '').trim() || `Clinician ${decision} flag during triage review`;
    setActionBusy(true);
    try {
      await api.post(`/doctor/assessments/${id}/flags/${flagId}`, { decision, reason });
      await loadAssessment();
    } finally {
      setActionBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    const res = await api.get(`/doctor/assessments/${id}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.assessment.referenceNumber}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading patient assessment...</div>;
  if (!data) return <div className="p-8 text-center text-red-600">Assessment not found.</div>;

  const { assessment, patient, aiSummary, riskFlags, followUp, ocrResults, medicalReports, doctorReviews } = data;

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigate('/doctor/queue')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Queue
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl font-bold text-slate-900">Patient Report Review</h1>
            <span className="font-mono text-sm font-bold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-lg">
              {assessment.referenceNumber}
            </span>
            <StatusBadge status={assessment.status} />
            <UrgencyBadge urgency={assessment.highestUrgency} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <Download className="w-4 h-4" /> PDF
          </button>
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => submitReviewAction('marked_reviewed')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            <CheckCircle2 className="w-4 h-4" /> Mark Reviewed
          </button>
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => submitReviewAction('escalated')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold"
          >
            <AlertTriangle className="w-4 h-4" /> Escalate
          </button>
          <button
            type="button"
            onClick={() => setShowReferralModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
          >
            Prepare Referral
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {feedbackMsg}
        </div>
      )}

      {/* Two-column layout matching mockup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Patient Data, Symptoms, OCR, Q&A */}
        <div className="lg:col-span-6 space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-slate-900">Patient Information</h2>
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
              <p><span className="font-semibold">Name:</span> {patient?.name}</p>
              <p><span className="font-semibold">Ref No:</span> {assessment.referenceNumber}</p>
              <p><span className="font-semibold">Age:</span> {patient?.age ?? 'Not provided'}</p>
              <p><span className="font-semibold">Gender:</span> {patient?.gender || 'Not provided'}</p>
              <p><span className="font-semibold">Language:</span> {assessment.preferredLanguage}</p>
              <p><span className="font-semibold">Submitted:</span> {new Date(assessment.submittedAt).toLocaleString()}</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-slate-900">Symptoms &amp; Input</h2>
            <div className="text-sm text-slate-700 space-y-2">
              <p><span className="font-semibold">Main Complaint:</span> {aiSummary?.mainComplaint || assessment.mainComplaint}</p>
              {assessment.symptomsText && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-xs font-semibold text-slate-500 mb-1">Original Text Input</p>
                  <p>{assessment.symptomsText}</p>
                </div>
              )}
              {assessment.voiceTranscript && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-xs font-semibold text-slate-500 mb-1">Voice Transcription ({assessment.voiceLanguage})</p>
                  <p>{assessment.voiceTranscript}</p>
                </div>
              )}
              {assessment.translatedSymptomsEn && assessment.translatedSymptomsEn !== assessment.symptomsText && (
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-100">
                  <p className="text-xs font-semibold text-sky-700 mb-1">English Translation</p>
                  <p>{assessment.translatedSymptomsEn}</p>
                </div>
              )}
              <p className="text-xs text-slate-500">
                Duration: {aiSummary?.duration || 'Not specified'} | Timeline: {aiSummary?.timeline || 'Not specified'}
              </p>
            </div>
          </div>

          {/* Medical Reports & OCR */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              Uploaded Reports &amp; OCR Values
            </h2>
            {medicalReports?.length > 0 ? (
              <div className="space-y-3">
                {medicalReports.map((rep) => {
                  const ocr = ocrResults?.find((o) => o.medicalReportId === rep._id);
                  return (
                    <div key={rep._id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800">{rep.originalFilename}</span>
                        <span className="text-slate-500">{rep.sourceType}</span>
                      </div>
                      {ocr && (
                        <>
                          <p className="text-slate-600 whitespace-pre-line">{ocr.verifiedText || ocr.rawText || 'No text'}</p>
                          {ocr.extractedValues?.length > 0 && (
                            <ul className="list-disc pl-4 text-slate-700">
                              {ocr.extractedValues.map((v, i) => (
                                <li key={i}>
                                  <strong>{v.parameter}:</strong> {v.value} {v.unit}
                                </li>
                              ))}
                            </ul>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No medical reports uploaded.</p>
            )}
          </div>

          {/* Follow-Up Questions */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-slate-900">Follow-Up Questions &amp; Missing Info</h2>
            {followUp?.questions?.length > 0 ? (
              <div className="space-y-2">
                {followUp.questions.map((q) => (
                  <div key={q.questionId} className="p-2.5 rounded-xl bg-slate-50 text-xs">
                    <p className="font-semibold text-slate-800">{q.questionText}</p>
                    <p className="text-blue-700 font-semibold mt-0.5">
                      Answer: {q.skipped ? 'Skipped' : q.answer || 'Not answered'}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No follow-up questions recorded.</p>
            )}
            {aiSummary?.missingOrUnavailableInfo?.length > 0 && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                <strong>Missing Info:</strong> {aiSummary.missingOrUnavailableInfo.join(', ')}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: AI Summary vs Doctor Notes + Risk Flags */}
        <div className="lg:col-span-6 space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex border-b border-slate-200 gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('ai_summary')}
                className={`pb-2.5 text-sm font-semibold border-b-2 transition ${
                  activeTab === 'ai_summary'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                AI Summary &amp; Clinical Edit
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('risk_flags')}
                className={`pb-2.5 text-sm font-semibold border-b-2 transition ${
                  activeTab === 'risk_flags'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Risk Flags ({riskFlags?.length || 0})
              </button>
            </div>

            {activeTab === 'ai_summary' ? (
              <div className="space-y-4">
                {/* Strong separation: AI-generated advisory block */}
                <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-800 uppercase">
                      <Sparkles className="w-3.5 h-3.5" /> AI-Generated Summary (Advisory Only)
                    </span>
                    <span className="text-[11px] text-sky-600">{aiSummary?.generatedByModel}</span>
                  </div>
                  <p className="text-sm text-slate-800 leading-relaxed">
                    {aiSummary?.clinicalStaffSummary}
                  </p>
                  {aiSummary?.uncertaintyHighlights?.length > 0 && (
                    <p className="text-xs text-amber-800 bg-amber-50 p-2 rounded-lg border border-amber-200">
                      <strong>Uncertainty:</strong> {aiSummary.uncertaintyHighlights.join(' | ')}
                    </p>
                  )}
                </div>

                {/* Doctor-Approved / Edited Summary */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-teal-800 uppercase">
                    <Stethoscope className="w-3.5 h-3.5" /> Doctor-Verified / Edited Summary
                  </label>
                  <textarea
                    rows={3}
                    value={editedSummary}
                    onChange={(e) => setEditedSummary(e.target.value)}
                    className="w-full p-3 rounded-xl border border-teal-200 bg-teal-50/20 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => submitReviewAction('edited_summary')}
                      className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                    >
                      Save Corrected Summary
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => submitReviewAction('verified')}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                    >
                      Verify Information
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {riskFlags?.length > 0 ? (
                  riskFlags.map((flag) => (
                    <div key={flag._id} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">{flag.title}</span>
                        <UrgencyBadge urgency={flag.urgencyCategory} />
                      </div>
                      <p className="text-xs text-slate-700">{flag.reason}</p>
                      <p className="text-xs font-semibold text-slate-600">
                        Clinician Decision:{' '}
                        <span className="uppercase text-blue-700">{flag.doctorDecision}</span>
                        {flag.decisionReason ? ` — ${flag.decisionReason}` : ''}
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={flagReasons[flag._id] || ''}
                          onChange={(e) => setFlagReasons({ ...flagReasons, [flag._id]: e.target.value })}
                          placeholder="Reason for confirming or dismissing..."
                          className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleFlagDecision(flag._id, 'confirmed')}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFlagDecision(flag._id, 'dismissed')}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-500 py-4 text-center">No automated risk flags triggered.</p>
                )}
              </div>
            )}
          </div>

          {/* Doctor Notes & Request Additional Info */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-slate-900">Doctor Notes</h2>
            <textarea
              rows={3}
              value={doctorNotes}
              onChange={(e) => setDoctorNotes(e.target.value)}
              placeholder="Add clinical notes..."
              className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              disabled={actionBusy || !doctorNotes.trim()}
              onClick={() => submitReviewAction('added_notes')}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              Save Doctor Notes
            </button>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Request Additional Information from Patient
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={requestInfoMsg}
                  onChange={(e) => setRequestInfoMsg(e.target.value)}
                  placeholder="e.g., Please upload recent CBC blood report..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <button
                  type="button"
                  disabled={actionBusy || !requestInfoMsg.trim()}
                  onClick={() => submitReviewAction('requested_info')}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" /> Request
                </button>
              </div>
            </div>

            {doctorReviews?.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-xs font-bold uppercase text-slate-500">Review Audit History</p>
                {doctorReviews.map((rev) => (
                  <div key={rev._id} className="text-xs p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="font-semibold text-slate-800">{rev.action.replace('_', ' ')}</span>
                    {' • '}
                    <span className="text-slate-500">{new Date(rev.createdAt).toLocaleString()}</span>
                    {rev.notes && <p className="text-slate-700 mt-1">{rev.notes}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Referral Modal */}
      {showReferralModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Prepare Referral Summary</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Specialty</label>
                <input
                  type="text"
                  value={refSpecialty}
                  onChange={(e) => setRefSpecialty(e.target.value)}
                  placeholder="e.g., Cardiology / Pulmonology"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Facility / Hospital</label>
                <input
                  type="text"
                  value={refFacility}
                  onChange={(e) => setRefFacility(e.target.value)}
                  placeholder="District General Hospital"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Urgency</label>
                <select
                  value={refUrgency}
                  onChange={(e) => setRefUrgency(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="routine">Routine</option>
                  <option value="urgent">Urgent</option>
                  <option value="emergency">Emergency</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Referral Summary</label>
                <textarea
                  rows={3}
                  value={refSummary}
                  onChange={(e) => setRefSummary(e.target.value)}
                  placeholder="Clinical summary for receiving specialist..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowReferralModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!refSpecialty.trim() || !refSummary.trim() || actionBusy}
                onClick={() =>
                  submitReviewAction('referred', {
                    referral: {
                      referredToSpecialty: refSpecialty,
                      referredToFacility: refFacility,
                      urgency: refUrgency,
                      referralSummary: refSummary,
                    },
                  })
                }
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                Submit Referral
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
