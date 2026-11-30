import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

export type DemoRole = 'admin' | 'teacher' | 'student' | 'accountant';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signUp: (email: string, password: string, fullName: string, role: 'teacher' | 'student') => Promise<{ error: Error | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signInWithDemo?: (role: DemoRole) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const NEON_AUTH_BASE_URL = import.meta.env.VITE_NEON_AUTH_BASE_URL || 'https://ep-delicate-dream-bd7f4frb.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth';

const buildUserObject = (neonUser: any, token: string): { user: User; session: Session } => {
  const user = {
    id: neonUser.id,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {
      full_name: neonUser.name || '',
      role: neonUser.role || ''
    },
    aud: 'authenticated',
    confirmation_sent_at: neonUser.createdAt,
    email: neonUser.email,
    phone: '',
    created_at: neonUser.createdAt,
    confirmed_at: neonUser.createdAt,
    email_confirmed_at: neonUser.createdAt,
    last_sign_in_at: new Date().toISOString(),
    role: 'authenticated',
    updated_at: neonUser.updatedAt || new Date().toISOString(),
    identities: [],
    is_anonymous: false,
    factors: []
  } as unknown as User;

  const session = {
    access_token: token,
    token_type: 'bearer',
    expires_in: 86400,
    refresh_token: token,
    user,
    expires_at: Math.floor(Date.now() / 1000) + 86400
  } as unknown as Session;

  return { user, session };
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem('neon_auth_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [session, setSession] = useState<Session | null>(() => {
    try {
      const savedUser = localStorage.getItem('neon_auth_user');
      const token = localStorage.getItem('neon_auth_jwt');
      if (savedUser && token) {
        return buildUserObject(JSON.parse(savedUser), token).session;
      }
    } catch {
      return null;
    }
    return null;
  });

  const [loading, setLoading] = useState(true);

  // Restore session on mount
  useEffect(() => {
    const checkSession = async () => {
      try {
        const token = localStorage.getItem('neon_auth_jwt');
        const savedUser = localStorage.getItem('neon_auth_user');
        if (token && savedUser) {
          const parsedUser = JSON.parse(savedUser);
          const { user: restoredUser, session: restoredSession } = buildUserObject(parsedUser, token);
          setUser(restoredUser);
          setSession(restoredSession);
        } else {
          setUser(null);
          setSession(null);
        }
      } catch (err) {
        console.error('Session restore error:', err);
      } finally {
        setLoading(false);
      }
    };

    checkSession();
  }, []);

  const signIn = async (email: string, password: string): Promise<{ error: Error | null }> => {
    try {
      const res = await fetch(`${NEON_AUTH_BASE_URL}/sign-in/email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': window.location.origin
        },
        credentials: 'include',
        body: JSON.stringify({ email, password })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        return { error: new Error(errData.message || 'Invalid email or password') };
      }

      const data = await res.json();
      
      // Fetch signed JWT token
      const tokenRes = await fetch(`${NEON_AUTH_BASE_URL}/token`, {
        headers: {
          'Origin': window.location.origin
        },
        credentials: 'include'
      });

      let jwt = data.token;
      if (tokenRes.ok) {
        const tokenData = await tokenRes.json();
        if (tokenData?.token) jwt = tokenData.token;
      }

      const neonUser = data.user;
      localStorage.setItem('neon_auth_jwt', jwt);
      localStorage.setItem('neon_auth_user', JSON.stringify(neonUser));

      const { user: authUser, session: authSession } = buildUserObject(neonUser, jwt);
      setUser(authUser);
      setSession(authSession);

      return { error: null };
    } catch (err: any) {
      return { error: new Error(err.message || 'Authentication failed') };
    }
  };

  const signUp = async (
    email: string,
    password: string,
    fullName: string,
    role: 'teacher' | 'student'
  ): Promise<{ error: Error | null }> => {
    try {
      const res = await fetch(`${NEON_AUTH_BASE_URL}/sign-up/email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': window.location.origin
        },
        credentials: 'include',
        body: JSON.stringify({ email, password, name: fullName })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        return { error: new Error(errData.message || 'Registration failed') };
      }

      const data = await res.json();
      const tokenRes = await fetch(`${NEON_AUTH_BASE_URL}/token`, {
        headers: { 'Origin': window.location.origin },
        credentials: 'include'
      });

      let jwt = data.token;
      if (tokenRes.ok) {
        const tokenData = await tokenRes.json();
        if (tokenData?.token) jwt = tokenData.token;
      }

      const neonUser = data.user;
      localStorage.setItem('neon_auth_jwt', jwt);
      localStorage.setItem('neon_auth_user', JSON.stringify(neonUser));

      const { user: authUser, session: authSession } = buildUserObject(neonUser, jwt);
      setUser(authUser);
      setSession(authSession);

      // Create profile and role in database via Data API
      try {
        await supabase.from('profiles').insert({
          user_id: neonUser.id,
          email,
          full_name: fullName,
          role
        });

        await supabase.from('user_roles').insert({
          user_id: neonUser.id,
          role
        });
      } catch (dbErr) {
        console.warn('Profile sync notice:', dbErr);
      }

      return { error: null };
    } catch (err: any) {
      return { error: new Error(err.message || 'Registration failed') };
    }
  };

  const signOut = async () => {
    try {
      await fetch(`${NEON_AUTH_BASE_URL}/sign-out`, {
        method: 'POST',
        headers: { 'Origin': window.location.origin },
        credentials: 'include'
      }).catch(() => {});
    } finally {
      localStorage.removeItem('neon_auth_jwt');
      localStorage.removeItem('neon_auth_user');
      localStorage.removeItem('demo_user_session');
      setUser(null);
      setSession(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
