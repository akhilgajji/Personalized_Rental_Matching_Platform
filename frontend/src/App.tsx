import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './app/AuthContext';
import { Navbar } from './components/layout/Navbar';
import { WelcomePage } from './pages/WelcomePage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SearchPage } from './pages/SearchPage';
import { AiMatchPage } from './pages/AiMatchPage';
import { CompareNegotiatePage } from './pages/CompareNegotiatePage';
import { PropertyDetailsPage } from './pages/PropertyDetailsPage';
import { TenantDashboardPage } from './pages/TenantDashboardPage';
import { LandlordDashboardPage } from './pages/LandlordDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { ProfilePage } from './pages/ProfilePage';
import { MaintenancePage } from './pages/MaintenancePage';
import { NotificationsPage } from './pages/NotificationsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({
  children,
  roles,
}: {
  children: React.ReactNode;
  roles?: string[];
}) {
  const { user } = useAuth();
  if (!user) {
    const loginUrl = roles?.includes('admin') && roles.length === 1 ? '/login?portal=admin' : '/login';
    return <Navigate to={loginUrl} replace />;
  }
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AppShellLayout() {
  const location = useLocation();
  const isStandaloneWelcome =
    location.pathname === '/' || location.pathname === '/welcome';
  const isDashboardLayout =
    location.pathname.startsWith('/dashboard/') || location.pathname === '/maintenance';
  const hideOuterChrome = isStandaloneWelcome || isDashboardLayout;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {!hideOuterChrome && <Navbar />}
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<WelcomePage />} />
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/discover" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/ai-match" element={<AiMatchPage />} />
          <Route path="/compare" element={<CompareNegotiatePage />} />
          <Route path="/properties/:id" element={<PropertyDetailsPage />} />

          <Route
            path="/dashboard/tenant/*"
            element={
              <ProtectedRoute roles={['tenant', 'guest', 'admin']}>
                <TenantDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/landlord/*"
            element={
              <ProtectedRoute roles={['landlord', 'property_manager', 'admin']}>
                <LandlordDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin/*"
            element={
              <ProtectedRoute roles={['admin']}>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/maintenance"
            element={
              <ProtectedRoute>
                <MaintenancePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <ProtectedRoute>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {!hideOuterChrome && (
        <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
          Personalized Rental Matching Platform — Houses • Hotels • Resorts • PGs • Hostels
        </footer>
      )}
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppShellLayout />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
