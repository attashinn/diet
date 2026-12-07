import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, DemoRole } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { requestNeonPasswordReset } from '@/lib/neon-admin';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useToast } from '@/hooks/use-toast';
import { Eye, EyeOff, Mail, Lock, User, GraduationCap, Users, ArrowLeft, CheckCircle2, Loader2, ShieldCheck, DollarSign } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import dietLogo from '@/assets/diet-logo.jpeg';

type AuthView = 'auth' | 'forgot-password' | 'reset-password';

const Auth = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, signIn, signUp, signOut, signInWithDemo, loading } = useAuth();
  const { toast } = useToast();
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [view, setView] = useState<AuthView>('auth');
  
  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  
  // Signup form state
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupFullName, setSignupFullName] = useState('');
  const [signupRole, setSignupRole] = useState<'teacher' | 'student'>('student');

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetEmailSent, setResetEmailSent] = useState(false);

  // Reset password state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordResetSuccess, setPasswordResetSuccess] = useState(false);

  // Check for password reset token or requested portal in URL
  const resetToken = searchParams.get('token');
  const requestedPortal = searchParams.get('portal');
  const portalLabelMap: Record<string, string> = {
    student: 'Student Portal',
    teacher: 'Faculty Portal',
    admin: 'Admin Dashboard',
    accountant: 'Accounts Portal',
    hod: 'HOD Portal',
  };
  const requestedPortalLabel = requestedPortal ? portalLabelMap[requestedPortal] : undefined;
  useEffect(() => {
    const accessToken = searchParams.get('access_token');
    const type = searchParams.get('type');
    
    if (type === 'recovery' || accessToken || resetToken) {
      setView('reset-password');
    }
  }, [searchParams, resetToken]);

  const navigateToRoleDashboard = async (userId?: string, _userEmail?: string) => {
    let userRole = '';
    if (userId) {
      const [profRes, roleRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('account_status, suspension_reason, revocation_reason')
          .eq('user_id', userId)
          .maybeSingle(),
        supabase.rpc('get_user_role', { _user_id: userId }),
      ]);

      const prof = profRes.data;
      if (prof?.account_status === 'suspended' || prof?.account_status === 'revoked') {
        await signOut();
        toast({
          title: prof.account_status === 'suspended' ? 'Account Suspended' : 'Access Revoked',
          description:
            prof.account_status === 'suspended'
              ? prof.suspension_reason || 'Your account is currently suspended. Contact an administrator.'
              : prof.revocation_reason || 'Your portal permissions have been revoked. Contact an administrator.',
          variant: 'destructive',
        });
        return;
      }

      if (!roleRes.error && roleRes.data) {
        userRole = roleRes.data as string;
      }
    }

    if (userRole === 'admin') navigate('/admin');
    else if (userRole === 'hod') navigate('/hod');
    else if (userRole === 'teacher') navigate('/teacher');
    else if (userRole === 'student') navigate('/student');
    else if (userRole === 'accountant') navigate('/accounts');
    else {
      toast({
        title: 'No Active Role Assigned',
        description: 'Contact an administrator to activate your portal access.',
        variant: 'destructive',
      });
    }
  };

  useEffect(() => {
    if (!loading && user?.id && searchParams.get('oauth') === '1') {
      void navigateToRoleDashboard(user.id, user.email);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user?.id, searchParams]);

  const validateEmail = (email: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validateEmail(loginEmail)) {
      toast({
        title: "Invalid Email",
        description: "Please enter a valid email address.",
        variant: "destructive"
      });
      return;
    }

    if (loginPassword.length < 6) {
      toast({
        title: "Invalid Password",
        description: "Password must be at least 6 characters.",
        variant: "destructive"
      });
      return;
    }

    setIsSubmitting(true);
    
    const { error } = await signIn(loginEmail, loginPassword);
    
    if (error) {
      toast({
        title: "Sign In Failed",
        description: error.message === "Invalid login credentials" 
          ? "Invalid email or password" 
          : error.message,
        variant: "destructive"
      });
    } else {
      toast({
        title: "Welcome Back!",
        description: "Signed in successfully",
      });
      const savedUser = localStorage.getItem('neon_auth_user');
      const parsed = savedUser ? JSON.parse(savedUser) : null;
      await navigateToRoleDashboard(parsed?.id, loginEmail);
    }
    
    setIsSubmitting(false);
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!signupFullName.trim()) {
      toast({
        title: "Name Required",
        description: "Please enter your full name.",
        variant: "destructive"
      });
      return;
    }

    if (!validateEmail(signupEmail)) {
      toast({
        title: "Invalid Email",
        description: "Please enter a valid email address.",
        variant: "destructive"
      });
      return;
    }

    if (signupPassword.length < 6) {
      toast({
        title: "Password Too Short",
        description: "Password must be at least 6 characters.",
        variant: "destructive"
      });
      return;
    }

    setIsSubmitting(true);
    
    const { error } = await signUp(signupEmail, signupPassword, signupFullName, signupRole);
    
    if (error) {
      if (error.message.includes("already registered")) {
        toast({
          title: "Account Exists",
          description: "An account with this email already exists. Please sign in.",
          variant: "destructive"
        });
      } else {
        toast({
          title: "Registration Failed",
          description: error.message,
          variant: "destructive"
        });
      }
    } else {
      toast({
        title: "Registration Successful!",
        description: "Your account has been created. Please sign in.",
      });
    }
    
    setIsSubmitting(false);
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validateEmail(forgotEmail)) {
      toast({
        title: "Invalid Email",
        description: "Please enter a valid email address.",
        variant: "destructive"
      });
      return;
    }

    setIsSubmitting(true);
    
    try {
      const redirectUrl = `${window.location.origin}/auth`;
      await requestNeonPasswordReset(forgotEmail, redirectUrl);
      
      setResetEmailSent(true);
      toast({
        title: "Email Sent",
        description: "If an account matches this email, a password reset link has been dispatched.",
      });
    } catch (err: any) {
      toast({
        title: "Error Occurred",
        description: err.message || "Could not send password reset email.",
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (newPassword.length < 6) {
      toast({
        title: "Password Too Short",
        description: "Password must be at least 6 characters.",
        variant: "destructive"
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: "Passwords Do Not Match",
        description: "Both password fields must be identical.",
        variant: "destructive"
      });
      return;
    }

    setIsSubmitting(true);
    
    try {
      const neonAuthUrl =
        import.meta.env.VITE_NEON_AUTH_BASE_URL ||
        'https://ep-delicate-dream-bd7f4frb.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth';

      if (!resetToken) {
        throw new Error('Missing or expired password reset token. Please request a new reset link.');
      }

      const res = await fetch(`${neonAuthUrl}/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: window.location.origin,
        },
        body: JSON.stringify({ newPassword, token: resetToken }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Failed to update password.');
      }
      
      setPasswordResetSuccess(true);
      toast({
        title: "Success!",
        description: "Password has been successfully changed.",
      });

      setTimeout(() => {
        navigate('/');
      }, 2000);
    } catch (err: any) {
      toast({
        title: "Error Occurred",
        description: err.message || "Failed to update password.",
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setIsGoogleLoading(true);
    try {
      const neonAuthUrl =
        import.meta.env.VITE_NEON_AUTH_BASE_URL ||
        'https://ep-delicate-dream-bd7f4frb.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth';
      const redirectUrl = `${window.location.origin}/auth?oauth=1`;
      const res = await fetch(`${neonAuthUrl}/sign-in/social`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: window.location.origin,
        },
        credentials: 'include',
        body: JSON.stringify({ provider: 'google', callbackURL: redirectUrl }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) {
        throw new Error(data?.message || data?.error || 'Failed to initiate Google sign in.');
      }

      window.location.href = data.url;
    } catch (err: any) {
      toast({
        title: "Google Sign In Failed",
        description: err.message || "Failed to sign in with Google.",
        variant: "destructive"
      });
      setIsGoogleLoading(false);
    }
  };

  const handleDemoLogin = async (role: DemoRole) => {
    setIsSubmitting(true);
    const credentials: Record<DemoRole, { email: string; pass: string; label: string; dest: string }> = {
      admin: { email: 'admin@daffodil.ac.bd', pass: 'DietAdmin2026!#', label: 'Administrator', dest: '/admin' },
      teacher: { email: 'teacher@daffodil.ac.bd', pass: 'DietTeacher2026!#', label: 'Teacher', dest: '/teacher' },
      student: { email: 'student1@daffodil.ac.bd', pass: 'DietStudent2026!#', label: 'Student', dest: '/student' },
      accountant: { email: 'accounts@daffodil.ac.bd', pass: 'DietAccounts2026!#', label: 'Accountant', dest: '/accounts' }
    };
    const cred = credentials[role];
    setLoginEmail(cred.email);
    setLoginPassword(cred.pass);

    const { error } = await signIn(cred.email, cred.pass);
    if (error) {
      toast({
        title: "Sign In Failed",
        description: error.message,
        variant: "destructive"
      });
    } else {
      toast({
        title: "Welcome!",
        description: `Signed in successfully as ${cred.label}`,
      });
      navigate(cred.dest);
    }
    setIsSubmitting(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  // Forgot Password View
  if (view === 'forgot-password') {
    return (
      <div className="min-h-screen bg-background relative overflow-hidden flex items-center justify-center p-4">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-40 -right-40 w-80 h-80 rounded-full bg-primary/5 blur-3xl" />
          <div className="absolute -bottom-40 -left-40 w-80 h-80 rounded-full bg-secondary/10 blur-3xl" />
        </div>

        <Card className="w-full max-w-md relative z-10 glass-card">
          <CardHeader className="text-center space-y-4">
            <div className="mx-auto">
              <img 
                src={dietLogo} 
                alt="Daffodil Institute Logo" 
                className="w-20 h-20 object-contain mx-auto"
              />
            </div>
            <div>
              <CardTitle className="text-xl font-bold text-foreground">
                Forgot Password?
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                A password reset link will be sent to your email address
              </CardDescription>
            </div>
          </CardHeader>
          
          <CardContent>
            {resetEmailSent ? (
              <div className="text-center space-y-4">
                <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8 text-primary" />
                </div>
                <div>
                  <h3 className="font-semibold text-lg">Email Sent!</h3>
                  <p className="text-muted-foreground text-sm mt-2">
                    A password reset link has been dispatched to <strong>{forgotEmail}</strong>. 
                    Please check your inbox.
                  </p>
                </div>
                <Button 
                  variant="outline" 
                  className="w-full"
                  onClick={() => {
                    setView('auth');
                    setResetEmailSent(false);
                    setForgotEmail('');
                  }}
                >
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Back to Sign In
                </Button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="forgot-email">Email Address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="forgot-email"
                      type="email"
                      placeholder="your.email@example.com"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      className="pl-10"
                      required
                    />
                  </div>
                </div>
                
                <Button type="submit" className="w-full gradient-primary" disabled={isSubmitting}>
                  {isSubmitting ? "Sending Link..." : "Send Reset Link"}
                </Button>

                <Button 
                  type="button" 
                  variant="ghost" 
                  className="w-full"
                  onClick={() => setView('auth')}
                >
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Back to Sign In
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // Reset Password View
  if (view === 'reset-password') {
    return (
      <div className="min-h-screen bg-background relative overflow-hidden flex items-center justify-center p-4">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-40 -right-40 w-80 h-80 rounded-full bg-primary/5 blur-3xl" />
          <div className="absolute -bottom-40 -left-40 w-80 h-80 rounded-full bg-secondary/10 blur-3xl" />
        </div>

        <Card className="w-full max-w-md relative z-10 glass-card">
          <CardHeader className="text-center space-y-4">
            <div className="mx-auto">
              <img 
                src={dietLogo} 
                alt="Daffodil Institute Logo" 
                className="w-20 h-20 object-contain mx-auto"
              />
            </div>
            <div>
              <CardTitle className="text-xl font-bold text-foreground">
                Set New Password
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                Choose a secure password for your account
              </CardDescription>
            </div>
          </CardHeader>
          
          <CardContent>
            {passwordResetSuccess ? (
              <div className="text-center space-y-4">
                <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8 text-primary" />
                </div>
                <div>
                  <h3 className="font-semibold text-lg">Password Changed!</h3>
                  <p className="text-muted-foreground text-sm mt-2">
                    Your password has been successfully updated. Redirecting to homepage...
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="new-password">New Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="new-password"
                      type={showNewPassword ? "text" : "password"}
                      placeholder="New password (minimum 6 characters)"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="pl-10 pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">Confirm Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="confirm-password"
                      type={showNewPassword ? "text" : "password"}
                      placeholder="Repeat password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="pl-10"
                      required
                    />
                  </div>
                  {confirmPassword && newPassword !== confirmPassword && (
                    <p className="text-xs text-destructive">Passwords do not match</p>
                  )}
                </div>
                
                <Button 
                  type="submit" 
                  className="w-full gradient-primary" 
                  disabled={isSubmitting || newPassword.length < 6 || newPassword !== confirmPassword}
                >
                  {isSubmitting ? "Setting Password..." : "Set Password"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background relative overflow-hidden flex items-center justify-center p-4">
      {/* Architectural grid + subtle spotlight */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.4] dark:opacity-[0.16]"
        style={{
          backgroundImage:
            "linear-gradient(hsl(var(--border)) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--border)) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          maskImage: "radial-gradient(ellipse 70% 60% at 50% 40%, black 30%, transparent 100%)",
        }}
      />

      <Card className="w-full max-w-md relative z-10 surface-card shadow-elevated animate-scale-in">
        <div className="px-6 pt-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to DIET Website</span>
          </Link>
        </div>
        <CardHeader className="text-center space-y-3 pb-4 pt-3">
          <div className="mx-auto">
            <img 
              src={dietLogo} 
              alt="Daffodil Institute Logo" 
              className="w-12 h-12 rounded-xl object-cover mx-auto ring-1 ring-border/80 shadow-sm"
            />
          </div>
          <div>
            <CardTitle className="text-xl font-semibold tracking-tight text-foreground">
              DIET Academic OS
            </CardTitle>
            <CardDescription className="text-muted-foreground text-xs mt-1">
              {requestedPortalLabel
                ? `Sign in to access the ${requestedPortalLabel}`
                : 'Sign in to access your institution workspace'}
            </CardDescription>
            {requestedPortalLabel && (
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary/10 border border-primary/20 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                <span>Requested: {requestedPortalLabel}</span>
              </div>
            )}
          </div>
        </CardHeader>
        
        <CardContent>
          {user && (
            <div className="mb-4 p-3 bg-primary/10 border border-primary/20 rounded-lg text-xs flex items-center justify-between gap-2">
              <span className="text-foreground truncate">
                Signed in as: <strong>{user.email || user.user_metadata?.full_name || 'Active User'}</strong>
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  size="sm"
                  className="h-7 px-2.5 text-xs bg-primary text-primary-foreground hover:bg-primary/90"
                  onClick={() => navigateToRoleDashboard(user.id, user.email)}
                >
                  Go to Dashboard →
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10"
                  onClick={async () => {
                    await signOut();
                    window.location.reload();
                  }}
                >
                  Sign Out
                </Button>
              </div>
            </div>
          )}
          <Tabs defaultValue="login" className="w-full">
            <TabsList className="grid w-full grid-cols-2 mb-6">
              <TabsTrigger value="login">Sign In</TabsTrigger>
              <TabsTrigger value="signup">Register</TabsTrigger>
            </TabsList>
            
            <TabsContent value="login">
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="login-email">Email Address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="login-email"
                      type="email"
                      placeholder="your.email@example.com"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className="pl-10"
                      required
                    />
                  </div>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="login-password">Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Enter your password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="pl-10 pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="text-right">
                  <button
                    type="button"
                    onClick={() => setView('forgot-password')}
                    className="text-xs text-primary hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                
                <Button type="submit" className="w-full gradient-primary text-primary-foreground shadow-sm" disabled={isSubmitting}>
                  {isSubmitting ? "Signing in..." : "Sign In"}
                </Button>

                <div className="relative my-4">
                  <Separator />
                  <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-card px-2 text-xs text-muted-foreground">
                    or
                  </span>
                </div>

                <Button 
                  type="button" 
                  variant="outline" 
                  className="w-full text-xs" 
                  onClick={handleGoogleLogin}
                  disabled={isGoogleLoading}
                >
                  {isGoogleLoading ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24">
                      <path
                        fill="currentColor"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="currentColor"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="currentColor"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="currentColor"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                  )}
                  {isGoogleLoading ? "Please wait..." : "Continue with Google"}
                </Button>

                <div className="mt-6 pt-4 border-t border-border/60">
                  <p className="text-[11px] uppercase tracking-[0.05em] text-center text-muted-foreground font-medium mb-3">
                    Quick Portal Access
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs h-8 font-medium hover:border-primary/40 hover:bg-primary/[0.06] hover:text-primary"
                      onClick={() => handleDemoLogin('admin')}
                    >
                      <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
                      Admin
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs h-8 font-medium hover:border-primary/40 hover:bg-primary/[0.06] hover:text-primary"
                      onClick={() => handleDemoLogin('teacher')}
                    >
                      <Users className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
                      Faculty
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs h-8 font-medium hover:border-primary/40 hover:bg-primary/[0.06] hover:text-primary"
                      onClick={() => handleDemoLogin('student')}
                    >
                      <GraduationCap className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
                      Student
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs h-8 font-medium hover:border-primary/40 hover:bg-primary/[0.06] hover:text-primary"
                      onClick={() => handleDemoLogin('accountant')}
                    >
                      <DollarSign className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
                      Accounts
                    </Button>
                  </div>
                </div>
              </form>
            </TabsContent>
            
            <TabsContent value="signup">
              <form onSubmit={handleSignup} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="signup-name">Full Name</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="signup-name"
                      type="text"
                      placeholder="Your full name"
                      value={signupFullName}
                      onChange={(e) => setSignupFullName(e.target.value)}
                      className="pl-10"
                      required
                    />
                  </div>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="signup-email">Email Address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="signup-email"
                      type="email"
                      placeholder="your.email@example.com"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      className="pl-10"
                      required
                    />
                  </div>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="signup-password">Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="signup-password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Password (minimum 6 characters)"
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      className="pl-10 pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                
                <div className="space-y-3">
                  <Label>I am a:</Label>
                  <RadioGroup value={signupRole} onValueChange={(v) => setSignupRole(v as 'teacher' | 'student')}>
                    <div className="flex gap-4">
                      <div className="flex items-center space-x-2 flex-1 p-3 rounded-lg border border-border hover:border-primary/50 cursor-pointer transition-colors">
                        <RadioGroupItem value="teacher" id="role-teacher" />
                        <Label htmlFor="role-teacher" className="flex items-center gap-2 cursor-pointer text-xs font-medium">
                          <Users className="w-4 h-4 text-primary" />
                          <span>Teacher</span>
                        </Label>
                      </div>
                      <div className="flex items-center space-x-2 flex-1 p-3 rounded-lg border border-border hover:border-primary/50 cursor-pointer transition-colors">
                        <RadioGroupItem value="student" id="role-student" />
                        <Label htmlFor="role-student" className="flex items-center gap-2 cursor-pointer text-xs font-medium">
                          <GraduationCap className="w-4 h-4 text-secondary" />
                          <span>Student</span>
                        </Label>
                      </div>
                    </div>
                  </RadioGroup>
                </div>
                
                <Button type="submit" className="w-full gradient-primary text-primary-foreground shadow-sm" disabled={isSubmitting}>
                  {isSubmitting ? "Creating Account..." : "Create Account"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
};

export default Auth;
