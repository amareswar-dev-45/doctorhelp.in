import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, AlertTriangle, CheckCircle2, FileText } from 'lucide-react';
import api from '../../api/client';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge';

export default function PatientReportDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get(`/patient/reports/${id}`)
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [id]);

  const handleDownloadPdf = async () => {
    const res = await api.get(`/patient/reports/${id}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.assessment.referenceNumber}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading report...</div>;
  if (!data) return <div className="p-8 text-center text-red-600">Report not found.</div>;

  const { assessment, patient, aiSummary, riskFlags, followUp, ocrResults, doctorReviews } = data;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigate('/patient/reports')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to My Reports
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl font-bold font-mono text-slate-900">
              {assessment.referenceNumber}
            </h1>
            <StatusBadge status={assessment.status} />
            <UrgencyBadge urgency={assessment.highestUrgency} />
          </div>
          <p className="text-xs text-slate-500">
            Submitted: {new Date(assessment.submittedAt).toLocaleString()}
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadPdf}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold self-start"
        >
          <Download className="w-4 h-4" />
          <span>Download PDF</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Symptom Summary */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-slate-900">Symptom Summary</h2>
            <p className="text-sm text-slate-700">
              <span className="font-semibold">Main Complaint:</span> {aiSummary?.mainComplaint || assessment.mainComplaint}
            </p>
            <p className="text-sm text-slate-700 whitespace-pre-line">
              <span className="font-semibold">Patient-Reported Details:</span>{' '}
              {assessment.symptomsText || assessment.voiceTranscript || 'N/A'}
            </p>
            <p className="text-xs text-slate-500">Duration: {aiSummary?.duration || 'Not specified'}</p>
          </div>

          {/* OCR Results */}
          {ocrResults?.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                Medical Report OCR Summary
              </h2>
              {ocrResults.map((o, idx) => (
                <div key={o._id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                  <p className="font-semibold text-slate-700">Document {idx + 1}</p>
                  <p className="text-slate-600 whitespace-pre-line">{o.verifiedText || o.rawText || 'No text'}</p>
                </div>
              ))}
            </div>
          )}

          {/* Follow-up Q&A */}
          {followUp?.questions?.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
              <h2 className="text-base font-bold text-slate-900">Follow-Up Questions &amp; Answers</h2>
              <div className="space-y-2.5">
                {followUp.questions.map((q) => (
                  <div key={q.questionId} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-sm">
                    <p className="font-medium text-slate-800">{q.questionText}</p>
                    <p className="text-xs text-blue-700 font-semibold mt-1">
                      Answer: {q.skipped ? 'Skipped' : q.answer || 'Not answered'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Doctor Notes */}
          {doctorReviews?.length > 0 && (
            <div className="bg-white rounded-2xl border border-teal-200 p-5 shadow-xs space-y-3">
              <h2 className="text-base font-bold text-teal-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-teal-600" />
                Doctor Review Updates
              </h2>
              {doctorReviews.map((rev) => (
                <div key={rev._id} className="p-3 rounded-xl bg-teal-50/70 border border-teal-100 text-sm">
                  <p className="text-xs text-teal-700 font-semibold uppercase">
                    {rev.action.replace('_', ' ')} • {new Date(rev.createdAt).toLocaleString()}
                  </p>
                  {rev.notes && <p className="text-slate-800 mt-1">{rev.notes}</p>}
                  {rev.requestedInfoMessage && (
                    <p className="text-purple-800 mt-1 font-medium">
                      Requested Info: {rev.requestedInfoMessage}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: QR + AI Summary + Risk Flags */}
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs text-center space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Secure Doctor Lookup QR</h3>
            {assessment.qrCodeDataUrl && (
              <img
                src={assessment.qrCodeDataUrl}
                alt="QR Code"
                className="w-44 h-44 mx-auto rounded-xl border border-slate-200 p-2"
              />
            )}
            <p className="text-xs text-slate-500">
              Patient: {patient?.name} • Age: {patient?.age ?? 'N/A'}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900">AI Triage Summary (Advisory)</h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              {aiSummary?.doctorEditedSummary || aiSummary?.clinicalStaffSummary}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Rules-Based Risk Flags
            </h3>
            {riskFlags?.length > 0 ? (
              riskFlags.map((f) => (
                <div key={f._id} className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-900">{f.title}</span>
                    <UrgencyBadge urgency={f.urgencyCategory} />
                  </div>
                  <p className="text-amber-800">{f.reason}</p>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-500">No automated warning flags triggered.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
