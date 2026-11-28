import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Plus, Search } from 'lucide-react';
import api from '../../api/client';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge';

export default function PatientReportsList() {
  const [reports, setReports] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    api
      .get('/patient/reports')
      .then((res) => setReports(res.data.reports || []))
      .finally(() => setLoading(false));
  }, []);

  const filtered = reports.filter(
    (r) =>
      r.referenceNumber.toLowerCase().includes(search.toLowerCase()) ||
      (r.mainComplaint || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Health Reports</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            View all submitted assessments, QR codes, and doctor review updates.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/patient/assess')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition"
        >
          <Plus className="w-4 h-4" />
          <span>New Assessment</span>
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by reference number (e.g. HT-2026-000001) or symptom..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {loading ? (
        <p className="text-sm text-slate-500 py-8 text-center">Loading reports...</p>
      ) : filtered.length === 0 ? (
        <div className="text-center py-10">
          <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-500">No matching reports found.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => (
            <div
              key={r._id}
              onClick={() => navigate(`/patient/reports/${r._id}`)}
              className="p-4 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/30 transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-mono text-sm font-bold text-slate-900">
                    {r.referenceNumber}
                  </span>
                  <StatusBadge status={r.status} />
                  <UrgencyBadge urgency={r.highestUrgency} />
                </div>
                <p className="text-sm font-medium text-slate-800">
                  {r.mainComplaint || 'Symptom Assessment'}
                </p>
                <p className="text-xs text-slate-500">
                  Submitted: {new Date(r.submittedAt).toLocaleString()}
                </p>
              </div>
              <span className="text-xs font-semibold text-blue-600">Open Report →</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
