import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useAuth as useClerkAuth, useUser as useClerkUser } from '@clerk/react';

const AuthContext = createContext(null);
const API_ROOT = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');
const API = `${API_ROOT}/api`;
export const SOCKET_URL = API_ROOT;
let refreshPromise = null;

export function AuthProvider({ children, clerkMode = false }) {
  if (clerkMode) return <ClerkBackedProvider>{children}</ClerkBackedProvider>;
  return <LegacyAuthProvider>{children}</LegacyAuthProvider>;
}

function ClerkBackedProvider({ children }) {
  const { isLoaded, isSignedIn, getToken, signOut } = useClerkAuth();
  const { user: clerkUser } = useClerkUser();
  const [token, setToken] = useState(null);
  const [tokenReady, setTokenReady] = useState(false);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setToken(null);
      setTokenReady(true);
      return;
    }
    let active = true;
    const syncToken = (forceRefresh = false) =>
      getToken(forceRefresh ? { skipCache: true } : undefined)
        .then(t => { if (active && t) setToken(t); })
        .catch(() => {})
        .finally(() => { if (active) setTokenReady(true); });

    syncToken(false);
    const timer = setInterval(() => syncToken(true), 45_000);
    return () => { active = false; clearInterval(timer); };
  }, [isLoaded, isSignedIn, getToken]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init = {}) => {
      const response = await originalFetch(input, init);
      const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
      const authHeader = headers.get('Authorization');
      if (response.status !== 401 || !authHeader?.startsWith('Bearer ')) {
        return response;
      }
      try {
        const freshToken = await getToken({ skipCache: true });
        if (!freshToken) return response;
        setToken(freshToken);
        const retryHeaders = new Headers(headers);
        retryHeaders.set('Authorization', `Bearer ${freshToken}`);
        return originalFetch(input, { ...init, headers: retryHeaders });
      } catch {
        return response;
      }
    };
    return () => { window.fetch = originalFetch; };
  }, [isLoaded, isSignedIn, getToken]);

  const logout = useCallback(async () => { await signOut(); setToken(null); }, [signOut]);
  const user = clerkUser ? { name: clerkUser.fullName || clerkUser.firstName, email: clerkUser.primaryEmailAddress?.emailAddress } : null;
  const getAuthToken = useCallback(() => getToken({ skipCache: true }), [getToken]);
  const loading = !isLoaded || !tokenReady;
  return <AuthContext.Provider value={{ user, token, loading, getAuthToken, login: async () => {}, signup: async () => {}, logout }}>{children}</AuthContext.Provider>;
}

function LegacyAuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);

  // Keep every authenticated request consistent. A short-lived access token
  // can expire while the refresh-token cookie is still valid.
  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    const refreshAccessToken = async () => {
      if (!refreshPromise) {
        refreshPromise = originalFetch(`${API}/auth/refresh`, {
          method: 'POST', credentials: 'include',
        }).then(async response => {
          if (!response.ok) throw new Error('Session expired');
          const data = await response.json();
          localStorage.setItem('token', data.accessToken);
          window.dispatchEvent(new CustomEvent('auth:token-refreshed', { detail: data.accessToken }));
          return data.accessToken;
        }).finally(() => { refreshPromise = null; });
      }
      return refreshPromise;
    };

    window.fetch = async (input, init = {}) => {
      const response = await originalFetch(input, init);
      const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
      const authHeader = headers.get('Authorization');
      if (response.status !== 401 || !authHeader?.startsWith('Bearer ') || input?.toString?.().includes('/auth/refresh')) {
        return response;
      }
      try {
        const nextToken = await refreshAccessToken();
        const retryHeaders = new Headers(headers);
        retryHeaders.set('Authorization', `Bearer ${nextToken}`);
        return originalFetch(input, { ...init, headers: retryHeaders, credentials: 'include' });
      } catch {
        window.dispatchEvent(new CustomEvent('auth:expired'));
        return response;
      }
    };
    return () => { window.fetch = originalFetch; };
  }, []);

  useEffect(() => {
    const onRefresh = event => { setToken(event.detail); };
    const onExpired = () => { localStorage.removeItem('token'); setToken(null); setUser(null); };
    window.addEventListener('auth:token-refreshed', onRefresh);
    window.addEventListener('auth:expired', onExpired);
    return () => {
      window.removeEventListener('auth:token-refreshed', onRefresh);
      window.removeEventListener('auth:expired', onExpired);
    };
  }, []);

  // Validate stored token on mount
  useEffect(() => {
    if (!token) { setLoading(false); return; }
    fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${token}` }, credentials: 'include' })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(data => setUser(data.user))
      .catch(() => { localStorage.removeItem('token'); setToken(null); })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const r = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email, password }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Login failed');
    localStorage.setItem('token', data.accessToken);
    setToken(data.accessToken);
    setUser(data.user);
    return data;
  }, []);

  const signup = useCallback(async (name, email, password) => {
    const r = await fetch(`${API}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ name, email, password }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Signup failed');
    localStorage.setItem('token', data.accessToken);
    setToken(data.accessToken);
    setUser(data.user);
    return data;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, loading, getAuthToken: async () => token, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
export const API_BASE = API;
