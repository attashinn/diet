import { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useUserRole, AppRole } from '@/hooks/useUserRole';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: AppRole[];
  redirectTo?: string;
}

export const ProtectedRoute = ({
  children,
  allowedRoles,
  redirectTo
}: ProtectedRouteProps) => {
  const { user, loading: authLoading } = useAuth();
  const { role, loading: roleLoading, isAdmin } = useUserRole(user?.id);
  const location = useLocation();

  if (authLoading || roleLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" />
          <p className="text-sm text-muted-foreground animate-pulse font-medium">Authenticating...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" state={{ from: location }} replace />;
  }

  if (allowedRoles && allowedRoles.length > 0) {
    // Admin always has access unless explicitly forbidden
    const hasRole = role && allowedRoles.includes(role);
    if (!hasRole && !isAdmin) {
      // Redirect to their respective dashboard
      const defaultDest = role === 'student'
        ? '/student'
        : role === 'teacher'
        ? '/teacher'
        : role === 'accountant'
        ? '/accounts'
        : '/';
      return <Navigate to={redirectTo || defaultDest} replace />;
    }
  }

  return <>{children}</>;
};

export default ProtectedRoute;
