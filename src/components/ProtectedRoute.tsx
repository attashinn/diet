import { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useUserRole, AppRole } from '@/hooks/useUserRole';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: AppRole[];
  redirectTo?: string;
  /**
   * Portal-exclusive routes (e.g. /teacher, /student) where admin should NOT
   * be redirected to their own dashboard — admin is not supposed to land there.
   * Set this to true for portal home dashboards so admin is redirected to /admin.
   */
  portalExclusive?: boolean;
}

export const ProtectedRoute = ({
  children,
  allowedRoles,
  redirectTo,
  portalExclusive = false,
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
    const hasRole = role && allowedRoles.includes(role);

    if (!hasRole) {
      // Admin bypass: admin can access shared utility pages (not portal-exclusive dashboards)
      if (isAdmin && !portalExclusive) {
        // Allow admin through to shared academic pages
        return <>{children}</>;
      }

      // Redirect to the user's correct home
      const defaultDest =
        role === 'student' ? '/student' :
        role === 'teacher' ? '/teacher' :
        role === 'accountant' ? '/accounts' :
        role === 'admin' ? '/admin' :
        '/';
      return <Navigate to={redirectTo || defaultDest} replace />;
    }
  }

  return <>{children}</>;
};

export default ProtectedRoute;
