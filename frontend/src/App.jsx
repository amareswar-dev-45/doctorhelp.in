import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import ProtectedRoute from './components/ProtectedRoute';

import AuthPage from './pages/AuthPage';
import PatientLayout from './pages/patient/PatientLayout';
import PatientDashboard from './pages/patient/PatientDashboard';
import NewAssessment from './pages/patient/NewAssessment';
import PatientReportsList from './pages/patient/PatientReportsList';
import PatientReportDetail from './pages/patient/PatientReportDetail';
import PatientProfile from './pages/patient/PatientProfile';

import DoctorLayout from './pages/doctor/DoctorLayout';
import DoctorDashboard from './pages/doctor/DoctorDashboard';
import DoctorQueue from './pages/doctor/DoctorQueue';
import DoctorQRScanner from './pages/doctor/DoctorQRScanner';
import DoctorReviewScreen from './pages/doctor/DoctorReviewScreen';
import DoctorReferrals from './pages/doctor/DoctorReferrals';
import DoctorProfile from './pages/doctor/DoctorProfile';

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'doctor' || user.role === 'admin' ? '/doctor' : '/patient'} replace />;
}

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<AuthPage />} />

            {/* Patient Routes */}
            <Route
              path="/patient"
              element={
                <ProtectedRoute allowedRoles={['patient']}>
                  <PatientLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<PatientDashboard />} />
              <Route path="assess" element={<NewAssessment />} />
              <Route path="reports" element={<PatientReportsList />} />
              <Route path="reports/:id" element={<PatientReportDetail />} />
              <Route path="profile" element={<PatientProfile />} />
              <Route path="settings" element={<PatientProfile />} />
            </Route>

            {/* Doctor Routes */}
            <Route
              path="/doctor"
              element={
                <ProtectedRoute allowedRoles={['doctor', 'admin']}>
                  <DoctorLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<DoctorDashboard />} />
              <Route path="queue" element={<DoctorQueue view="all" title="Patient Queue" />} />
              <Route path="pending" element={<DoctorQueue view="pending" title="Pending Reviews" />} />
              <Route path="reviewed" element={<DoctorQueue view="reviewed" title="Reviewed Cases" />} />
              <Route path="emergency" element={<DoctorQueue view="emergency" title="Emergency Flags" />} />
              <Route path="scan" element={<DoctorQRScanner />} />
              <Route path="lookup" element={<DoctorQRScanner />} />
              <Route path="assessments/:id" element={<DoctorReviewScreen />} />
              <Route path="referrals" element={<DoctorReferrals />} />
              <Route path="profile" element={<DoctorProfile />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </LanguageProvider>
  );
}
