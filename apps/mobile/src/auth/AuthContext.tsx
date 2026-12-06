import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { authAdapter, createApi, type BoroughBuddyApi } from '@/api/client';
import type { AuthSession } from '@/api/contracts';
import { isApiError } from '@/api/errors';
import { clearAccessToken, readAccessToken, saveAccessToken } from '@/auth/tokenStorage';
import { logger } from '@/utils/logger';

type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

interface AuthContextValue {
  status: AuthStatus;
  session: AuthSession | null;
  api: BoroughBuddyApi | null;
  mode: 'mock' | 'remote';
  /** True after the app signed the user out because the server stopped accepting the session. */
  sessionExpired: boolean;
  startEmailSignIn: (email: string) => Promise<{ codeRequired: boolean }>;
  verifyEmailCode: (email: string, code?: string) => Promise<void>;
  signInAsDemo: (userId: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<AuthSession | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const expiring = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = await readAccessToken();
        const restored = token ? await authAdapter.restoreSession(token) : null;
        if (token && !restored) await clearAccessToken();
        if (cancelled) return;
        setSession(restored);
        setStatus(restored ? 'signedIn' : 'signedOut');
      } catch {
        logger.warn('auth.restore_failed');
        if (!cancelled) setStatus('signedOut');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const establish = useCallback(
    async (next: AuthSession) => {
      await saveAccessToken(next.accessToken);
      queryClient.clear();
      setSession(next);
      setSessionExpired(false);
      setStatus('signedIn');
      logger.info('auth.signed_in', { userId: next.userId, mode: authAdapter.mode });
    },
    [queryClient],
  );

  const verifyEmailCode = useCallback(
    async (email: string, code?: string) =>
      establish(await authAdapter.verifyEmailCode(email, code)),
    [establish],
  );

  const signInAsDemo = useCallback(
    async (userId: string) => {
      if (!authAdapter.signInAsDemo) throw new Error('Demo sign-in is only available in mock mode');
      await establish(await authAdapter.signInAsDemo(userId));
    },
    [establish],
  );

  const signOut = useCallback(async () => {
    if (session) await authAdapter.signOut(session).catch(() => undefined);
    await clearAccessToken();
    queryClient.clear();
    setSession(null);
    setSessionExpired(false);
    setStatus('signedOut');
  }, [queryClient, session]);

  // A rejected session (e.g. the mock account was removed by "Reset demo data") signs out instead
  // of leaving every screen stuck on "Please sign in again". Query keys are ['user', userId, …], so
  // late failures from a previous account can't sign out the current one.
  useEffect(() => {
    expiring.current = false;
    if (!session) return;
    const expire = () => {
      if (expiring.current) return;
      expiring.current = true;
      logger.warn('auth.session_rejected');
      void signOut().then(() => setSessionExpired(true));
    };
    const unauthorized = (error: unknown) => isApiError(error) && error.code === 'unauthorized';
    const stopQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error') return;
      if (event.query.queryKey[1] !== session.userId) return;
      if (unauthorized(event.action.error)) expire();
    });
    const stopMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error') return;
      if (unauthorized(event.action.error)) expire();
    });
    return () => {
      stopQueries();
      stopMutations();
    };
  }, [queryClient, session, signOut]);

  const api = useMemo(() => (session ? createApi(session) : null), [session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      api,
      mode: authAdapter.mode,
      sessionExpired,
      startEmailSignIn: (email) => authAdapter.startEmailSignIn(email),
      verifyEmailCode,
      signInAsDemo,
      signOut,
    }),
    [status, session, api, sessionExpired, verifyEmailCode, signInAsDemo, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** API bound to the signed-in user. Only call from screens behind the signed-in guard. */
export function useApi(): BoroughBuddyApi {
  const { api } = useAuth();
  if (!api) throw new Error('useApi requires a signed-in session');
  return api;
}
