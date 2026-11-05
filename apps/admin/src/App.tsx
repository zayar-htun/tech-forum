import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './lib/auth';
import { AdminsPage } from './pages/AdminsPage';
import { Login } from './pages/Login';
import { MembersPage } from './pages/MembersPage';
import { BillingPage, PlansPage } from './pages/MoneyPages';
import { OverviewPage } from './pages/OverviewPage';
import { AdsReviewPage, AdvertisersPage, LawyersPage } from './pages/ReviewPages';

function Gate() {
  const { token, admin, ready } = useAuth();
  if (!ready || (token && !admin)) return <div className="ap-boot">Loading…</div>;
  if (!admin) return <Login />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<OverviewPage />} />
        <Route path="ads" element={<AdsReviewPage />} />
        <Route path="advertisers" element={<AdvertisersPage />} />
        <Route path="lawyers" element={<LawyersPage />} />
        <Route path="plans" element={<PlansPage />} />
        <Route path="billing" element={<BillingPage />} />
        <Route path="members" element={<MembersPage />} />
        <Route path="admins" element={<AdminsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Gate />
      </BrowserRouter>
    </AuthProvider>
  );
}
