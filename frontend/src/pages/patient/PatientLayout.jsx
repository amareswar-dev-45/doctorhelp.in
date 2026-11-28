import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  HeartPulse,
  LayoutDashboard,
  FileText,
  User,
  Settings,
  LogOut,
  Plus,
  Globe,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import DisclaimerBanner from '../../components/DisclaimerBanner';

export default function PatientLayout() {
  const { user, logout } = useAuth();
  const { lang, changeLang, t } = useLanguage();
  const navigate = useNavigate();

  const navItems = [
    { to: '/patient', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/patient/reports', label: 'My Reports', icon: FileText },
    { to: '/patient/profile', label: 'Profile', icon: User },
    { to: '/patient/settings', label: 'Settings', icon: Settings },
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <HeartPulse className="w-5 h-5" />
            </div>
            <span className="text-xl font-bold text-slate-900">{t('appTitle')}</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 bg-slate-100 rounded-xl px-2.5 py-1.5">
              <Globe className="w-4 h-4 text-slate-500" />
              <select
                value={lang}
                onChange={(e) => changeLang(e.target.value)}
                aria-label="Select Language"
                className="bg-transparent text-xs sm:text-sm font-medium text-slate-700 focus:outline-none cursor-pointer"
              >
                <option value="en">English</option>
                <option value="hi">हिन्दी (Hindi)</option>
                <option value="or">ଓଡ଼ିଆ (Odia)</option>
              </select>
            </div>

            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-bold text-sm flex items-center justify-center">
                {user?.name?.charAt(0)?.toUpperCase() || 'P'}
              </div>
              <span className="hidden sm:inline text-sm font-semibold text-slate-700">
                {user?.name}
              </span>
            </div>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col md:flex-row gap-6">
        {/* Sidebar */}
        <aside className="w-full md:w-56 shrink-0">
          <nav className="bg-white rounded-2xl border border-slate-200 p-2.5 shadow-xs flex md:flex-col gap-1 overflow-x-auto">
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
              onClick={handleLogout}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-600 transition whitespace-nowrap md:mt-4"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Logout</span>
            </button>
          </nav>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 space-y-6 pb-20 md:pb-8">
          <Outlet />
          <DisclaimerBanner compact />
        </main>
      </div>

      {/* Mobile Floating + Button */}
      <button
        type="button"
        onClick={() => navigate('/patient/assess')}
        aria-label="New Patient Assessment"
        className="md:hidden fixed bottom-5 right-5 z-40 w-14 h-14 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-lg flex items-center justify-center transition active:scale-95"
      >
        <Plus className="w-7 h-7" />
      </button>
    </div>
  );
}
