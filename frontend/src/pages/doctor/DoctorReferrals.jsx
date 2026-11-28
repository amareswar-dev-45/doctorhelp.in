import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Share2 } from 'lucide-react';
import api from '../../api/client';
import { UrgencyBadge } from '../../components/StatusBadge';

export default function DoctorReferrals() {
  const [referrals, setReferrals] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    api
      .get('/doctor/referrals')
      .then((res) => setReferrals(res.data.referrals || []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
      <div className="flex items-center gap-2.5">
        <Share2 className="w-5 h-5 text-teal-600" />
        <h1 className="text-xl font-bold text-slate-900">Clinical Referrals</h1>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500 py-8 text-center">Loading referrals...</p>
      ) : referrals.length === 0 ? (
        <p className="text-sm text-slate-500 py-8 text-center">No referrals prepared yet.</p>
      ) : (
        <div className="space-y-3">
          {referrals.map((ref) => (
            <div
              key={ref._id}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-sm font-bold text-slate-900">
                    {ref.assessmentId?.referenceNumber || 'Assessment'}
                  </span>
                  <UrgencyBadge urgency={ref.urgency} />
                </div>
                <p className="text-sm font-semibold text-slate-800">
                  {ref.referredToSpecialty} {ref.referredToFacility ? `— ${ref.referredToFacility}` : ''}
                </p>
                <p className="text-xs text-slate-600">{ref.referralSummary}</p>
              </div>
              {ref.assessmentId?._id && (
                <button
                  type="button"
                  onClick={() => navigate(`/doctor/assessments/${ref.assessmentId._id}`)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-blue-700 self-start"
                >
                  Open Case
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
