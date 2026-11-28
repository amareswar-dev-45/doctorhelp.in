import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  FileText,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  HeartHandshake,
} from 'lucide-react';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { StatusBadge } from '../../components/StatusBadge';

export default function PatientDashboard() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/patient/dashboard')
      .then((res) => setData(res.data))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, []);

  const stats = data?.stats || {
    totalCases: 0,
    pendingReviews: 0,
    reviewedReports: 0,
    emergencyFlags: 0,
  };
  const recentReports = data?.recentReports || [];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-sky-50 via-blue-50 to-teal-50 rounded-2xl border border-sky-100 p-6 flex items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <HeartHandshake className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              {t('welcome')}, {user?.name}!
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">{t('subtitle')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/patient/assess')}
          className="hidden sm:inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition"
        >
          <Plus className="w-4 h-4" />
          <span>{t('newAssessment')}</span>
        </button>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Total Cases</p>
            <p className="text-2xl font-bold text-slate-900">{loading ? '—' : stats.totalCases}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Pending Review</p>
            <p className="text-2xl font-bold text-slate-900">{loading ? '—' : stats.pendingReviews}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Reviewed</p>
            <p className="text-2xl font-bold text-slate-900">{loading ? '—' : stats.reviewedReports}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Emergency Flags</p>
            <p className="text-2xl font-bold text-slate-900">{loading ? '—' : stats.emergencyFlags}</p>
          </div>
        </div>
      </div>

      {/* Prominent + New Patient Assessment CTA + Recent Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col items-center justify-center text-center">
          <button
            type="button"
            onClick={() => navigate('/patient/assess')}
            className="w-24 h-24 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-lg hover:shadow-xl flex items-center justify-center transition transform hover:scale-105 active:scale-95 cursor-pointer"
            aria-label="New Patient Assessment"
          >
            <Plus className="w-11 h-11 stroke-[2.5]" />
          </button>
          <h2 className="mt-4 text-lg font-bold text-slate-900">{t('newAssessment')}</h2>
          <p className="mt-1 text-xs text-slate-500 max-w-xs">
            Describe symptoms by typing, speaking, uploading a medical report, or capturing a photo.
          </p>
        </div>

        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-slate-900">Recent Reports</h2>
            <button
              type="button"
              onClick={() => navigate('/patient/reports')}
              className="text-sm font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"
            >
              <span>View All</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500 py-8 text-center">Loading your reports...</p>
          ) : recentReports.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <FileText className="w-10 h-10 text-slate-300 mb-2" />
              <p className="text-sm font-medium text-slate-600">No assessments submitted yet</p>
              <p className="text-xs text-slate-400 mt-1">
                Click the + button to start your first health triage assessment.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {recentReports.map((r) => (
                <div
                  key={r._id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-slate-50 transition"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {r.referenceNumber}
                      </span>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="text-xs text-slate-500">
                      Submitted: {new Date(r.submittedAt).toLocaleString()}
                    </p>
                    {r.mainComplaint && (
                      <p className="text-xs text-slate-700 font-medium">{r.mainComplaint}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/patient/reports/${r._id}`)}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition self-start sm:self-center"
                  >
                    View
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
