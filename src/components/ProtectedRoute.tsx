import { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert, LogOut } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useUserRole, AppRole } from '@/hooks/useUserRole';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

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
  const { user, signOut, loading: authLoading } = useAuth();
  const { role, accountStatus, statusReason, loading: roleLoading, isAdmin } = useUserRole(user?.id);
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

  if (accountStatus === 'suspended' || accountStatus === 'revoked') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4" data-testid="account-blocked-banner">
        <Card className="max-w-md w-full border-destructive/30">
          <CardContent className="pt-6 text-center space-y-3">
            <ShieldAlert className="w-12 h-12 text-destructive mx-auto" />
            <h2 className="text-lg font-semibold text-foreground">
              {accountStatus === 'suspended' ? 'Account Suspended' : 'Access Permissions Revoked'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {statusReason ||
                (accountStatus === 'suspended'
                  ? 'Your account has been suspended by the DIET Administration.'
                  : 'Your portal permissions have been revoked by the DIET Administration.')}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await signOut();
                window.location.href = '/auth';
              }}
            >
              <LogOut className="w-4 h-4 mr-1.5" />
              Sign Out
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const hasRole = role && allowedRoles.includes(role);

    if (!hasRole) {
      // Admin bypass: admin can access shared utility pages (not portal-exclusive dashboards)
      if (isAdmin && !portalExclusive) {
        // Allow admin through to shared academic pages
        return <>{children}</>;
      }

      if (!role) {
        return (
          <div className="min-h-screen flex items-center justify-center bg-background p-4" data-testid="account-no-role-banner">
            <Card className="max-w-md w-full">
              <CardContent className="pt-6 text-center space-y-3">
                <ShieldAlert className="w-12 h-12 text-amber-500 mx-auto" />
                <h2 className="text-lg font-semibold text-foreground">No Active Portal Role</h2>
                <p className="text-sm text-muted-foreground">
                  Your account does not currently hold an active portal role. Contact a DIET Administrator.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    await signOut();
                    window.location.href = '/auth';
                  }}
                >
                  <LogOut className="w-4 h-4 mr-1.5" />
                  Sign Out
                </Button>
              </CardContent>
            </Card>
          </div>
        );
      }

      // Redirect to the user's correct home
      const defaultDest =
        role === 'student' ? '/student' :
        role === 'hod' ? '/hod' :
        role === 'teacher' ? '/teacher' :
        role === 'accountant' ? '/accounts' :
        role === 'admin' ? '/admin' :
        '/auth';
      return <Navigate to={redirectTo || defaultDest} replace />;
    }
  }

  return <>{children}</>;
};

export default ProtectedRoute;
