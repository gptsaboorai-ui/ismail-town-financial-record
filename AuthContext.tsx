import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from '../lib/firebase';
import { BOOTSTRAPPED_ADMIN_EMAIL, type AuthorizedUserRecord, type UserRole } from '../types/finance';

export type AccessState = 'loading' | 'unauthenticated' | 'unverified' | 'unauthorized' | 'ready';

interface AuthContextValue {
  user: User | null;
  accessState: AccessState;
  role: UserRole | null;
  isAdmin: boolean;
  isFinanceManager: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshAccess: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [accessState, setAccessState] = useState<AccessState>('loading');
  const [role, setRole] = useState<UserRole | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const resolveRole = async (firebaseUser: User | null) => {
    setAuthError(null);
    if (!firebaseUser) {
      setRole(null);
      setAccessState('unauthenticated');
      return;
    }

    const email = (firebaseUser.email || '').toLowerCase();
    if (!firebaseUser.emailVerified || !email) {
      setRole(null);
      setAccessState('unverified');
      return;
    }

    // Bootstrapped owner admin
    if (email === BOOTSTRAPPED_ADMIN_EMAIL) {
      setRole('admin');
      setAccessState('ready');
      return;
    }

    try {
      // Check /admins/{uid}
      const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
      if (adminSnap.exists()) {
        setRole('admin');
        setAccessState('ready');
        return;
      }

      // Check /authorizedUsers/{email}
      const accessSnap = await getDoc(doc(db, 'authorizedUsers', email));
      if (accessSnap.exists()) {
        const data = accessSnap.data() as Omit<AuthorizedUserRecord, 'id'>;
        if (data.active) {
          setRole(data.role);
          setAccessState('ready');
          return;
        }
      }

      setRole(null);
      setAccessState('unauthorized');
    } catch (err) {
      console.error('Failed to verify role:', err);
      setRole(null);
      setAccessState('unauthorized');
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      void resolveRole(firebaseUser);
    });
    return unsub;
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    }
  };

  const logout = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  const refreshAccess = async () => {
    setAccessState('loading');
    await resolveRole(auth.currentUser);
  };

  const isAdmin = role === 'admin';
  const isFinanceManager = role === 'admin' || role === 'manager' || role === 'accountant';

  return (
    <AuthContext.Provider
      value={{
        user,
        accessState,
        role,
        isAdmin,
        isFinanceManager,
        authError,
        signInWithGoogle,
        logout,
        refreshAccess,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
