import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Clock, CheckCircle2, AlertTriangle, Share2, QrCode } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from 'recharts';
import api from '../../api/client';
import DoctorQueue from './DoctorQueue';

const BAR_COLORS = {
  Low: '#10B981',
  Medium: '#F59E0B',
  High: '#F97316',
  Emergency: '#EF4444',
};

export default function DoctorDashboard() {
  const [dashboard, setDashboard] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/doctor/dashboard').then((res) => setDashboard(res.data));
  }, []);

  const stats = dashboard?.stats || {
    totalCases: 0,
    pendingReviews: 0,
    reviewedCases: 0,
    emergencyFlags: 0,
    referrals: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Clinical Triage Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Rules-based urgency flags are advisory signals only and require clinician verification.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/doctor/scan')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold shadow-xs self-start"
        >
          <QrCode className="w-4 h-4" />
          <span>Scan Patient QR</span>
        </button>
      </div>

      {/* 5 Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold">
            <Users className="w-4 h-4" /> Total Cases
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{stats.totalCases}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-amber-600 text-xs font-semibold">
            <Clock className="w-4 h-4" /> Pending Review
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{stats.pendingReviews}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-emerald-600 text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4" /> Reviewed
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{stats.reviewedCases}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-red-600 text-xs font-semibold">
            <AlertTriangle className="w-4 h-4" /> Emergency
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{stats.emergencyFlags}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs col-span-2 sm:col-span-1">
          <div className="flex items-center gap-2 text-teal-600 text-xs font-semibold">
            <Share2 className="w-4 h-4" /> Referrals
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{stats.referrals}</p>
        </div>
      </div>

      {/* Urgency Distribution Chart */}
      {dashboard?.urgencyDistribution && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-800 mb-3">Cases by Rules-Based Urgency Flag</h2>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dashboard.urgencyDistribution}>
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {dashboard.urgencyDistribution.map((entry) => (
                    <Cell key={entry.name} fill={BAR_COLORS[entry.name] || '#2563EB'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Embedded Patient Queue */}
      <DoctorQueue view="all" title="Patient Queue" />
    </div>
  );
}
