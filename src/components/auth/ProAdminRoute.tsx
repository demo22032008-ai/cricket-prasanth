import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

export function ProAdminRoute({ children }: { children: ReactNode }) {
  const { user, loading, isProAdmin } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingSpinner fullScreen label="Verifying Pro Admin permissions..." />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!isProAdmin) {
    return <Navigate to="/profile" replace />;
  }

  return <>{children}</>;
}

