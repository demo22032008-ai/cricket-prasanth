import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AdminRoute } from '@/components/auth/AdminRoute';
import { ProAdminRoute } from '@/components/auth/ProAdminRoute';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

const HomePage = lazy(() =>
  import('@/pages/HomePage').then((m) => ({ default: m.HomePage }))
);
const LoginPage = lazy(() =>
  import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('@/pages/RegisterPage').then((m) => ({ default: m.RegisterPage }))
);
const PlayersPage = lazy(() =>
  import('@/pages/PlayersPage').then((m) => ({ default: m.PlayersPage }))
);
const PublicPlayerPage = lazy(() =>
  import('@/pages/PublicPlayerPage').then((m) => ({ default: m.PublicPlayerPage }))
);
const TeamManagementPage = lazy(() =>
  import('@/pages/TeamManagementPage').then((m) => ({ default: m.TeamManagementPage }))
);
const PublicTeamPage = lazy(() =>
  import('@/pages/PublicTeamPage').then((m) => ({ default: m.PublicTeamPage }))
);
const TournamentsPage = lazy(() =>
  import('@/pages/TournamentsPage').then((m) => ({ default: m.TournamentsPage }))
);
const TournamentDetailPage = lazy(() =>
  import('@/pages/TournamentDetailPage').then((m) => ({
    default: m.TournamentDetailPage,
  }))
);
const AboutPage = lazy(() =>
  import('@/pages/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const TermsPage = lazy(() =>
  import('@/pages/TermsPage').then((m) => ({ default: m.TermsPage }))
);
const ProfilePage = lazy(() =>
  import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const AdminDashboardPage = lazy(() =>
  import('@/pages/AdminDashboardPage').then((m) => ({
    default: m.AdminDashboardPage,
  }))
);
const ProAdminDashboardPage = lazy(() =>
  import('@/pages/ProAdminDashboardPage').then((m) => ({
    default: m.ProAdminDashboardPage,
  }))
);
const MobileProfileCardPage = lazy(() =>
  import('@/pages/MobileProfileCardPage').then((m) => ({
    default: m.MobileProfileCardPage,
  }))
);

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<LoadingSpinner fullScreen label="Loading page..." />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/players" element={<PlayersPage />} />
              <Route path="/player/:playerId" element={<PublicPlayerPage />} />
              <Route path="/teams" element={<TeamManagementPage />} />
              <Route path="/team/:teamId" element={<PublicTeamPage />} />
              <Route path="/tournaments" element={<TournamentsPage />} />
              <Route path="/tournaments/:tournamentId" element={<TournamentDetailPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/mobile-card" element={<MobileProfileCardPage />} />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <AdminRoute>
                    <AdminDashboardPage />
                  </AdminRoute>
                }
              />
              <Route
                path="/pro-admin"
                element={
                  <ProAdminRoute>
                    <ProAdminDashboardPage />
                  </ProAdminRoute>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
