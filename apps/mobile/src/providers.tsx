import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { PropsWithChildren } from "react";
import { authClient } from "./auth-client.js";

interface AuthState {
  ready: boolean;
  userId: string | null;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  ready: false,
  userId: null,
  refresh: async () => undefined,
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: true,
    },
  },
});

export function AppProviders({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      const result = await authClient.getSession();
      setUserId(result.data?.user?.id ?? null);
    } catch {
      setUserId(null);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={{ ready, userId, refresh }}>
        {children}
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

export function useAuthState() {
  return useContext(AuthContext);
}
