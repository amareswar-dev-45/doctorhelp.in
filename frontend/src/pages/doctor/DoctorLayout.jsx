import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  HeartPulse,
  LayoutDashboard,
  Users,
  QrCode,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Share2,
  User,
  LogOut,
  Search,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import DisclaimerBanner from '../../components/DisclaimerBanner';

export default function DoctorLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [quickRef, setQuickRef] = useState('');

  const navItems = [
    { to: '/doctor', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/doctor/queue', label: 'Patient Queue', icon: Users },
    { to: '/doctor/scan', label: 'Scan QR', icon: QrCode },
    { to: '/doctor/pending', label: 'Pending Reviews', icon: Clock },
    { to: '/doctor/reviewed', label: 'Reviewed Cases', icon: CheckCircle2 },
    { to: '/doctor/emergency', label: 'Emergency Flags', icon: AlertTriangle },
    { to: '/doctor/referrals', label: 'Referrals', icon: Share2 },
    { to: '/doctor/profile', label: 'Profile', icon: User },
  ];

  const handleQuickLookup = (e) => {
    e.preventDefault();
    if (!quickRef.trim()) return;
    navigate(`/doctor/lookup?ref=${encodeURIComponent(quickRef.trim().toUpperCase())}`);
    setQuickRef('');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-xs">
              <HeartPulse className="w-5 h-5" />
            </div>
            <div>
              <span className="text-lg font-bold text-slate-900">HealthTriage</span>
              <span className="hidden sm:inline-block ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                Doctor Portal
              </span>
            </div>
          </div>

          <form onSubmit={handleQuickLookup} className="hidden md:flex items-center gap-2 flex-1 max-w-sm">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={quickRef}
                onChange={(e) => setQuickRef(e.target.value)}
                placeholder="Lookup Ref No (e.g. HT-2026-000001)"
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
            >
              Lookup
            </button>
          </form>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-full bg-teal-100 text-teal-700 font-bold text-sm flex items-center justify-center">
              {user?.name?.charAt(0)?.toUpperCase() || 'D'}
            </div>
            <div className="hidden sm:block text-right">
              <p className="text-sm font-semibold text-slate-800 leading-tight">{user?.name}</p>
              <p className="text-xs text-slate-500">{user?.specialization || 'Medical Officer'}</p>
            </div>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col lg:flex-row gap-6">
        <aside className="w-full lg:w-56 shrink-0">
          <nav className="bg-white rounded-2xl border border-slate-200 p-2.5 shadow-xs flex lg:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login');
              }}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-600 transition whitespace-nowrap lg:mt-4"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Logout</span>
            </button>
          </nav>
        </aside>

        <main className="flex-1 min-w-0 space-y-6">
          <Outlet />
          <DisclaimerBanner compact />
        </main>
      </div>
    </div>
  );
}
