// Accounts. The contract (root openapi.yaml, passed through by the Layanan Integrasi) has
// email + password: POST /auth/register, /auth/login (access + refresh token), /auth/refresh,
// /auth/logout. That is the sign-in used in HTTP mode. Google SSO via expo-auth-session
// (decided 2026-11-22) needs POST /auth/sso, which no backend has yet, so the Google button is
// only offered in mock mode (simulated, or real Google when client IDs are set).

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import * as SecureStore from 'expo-secure-store';
import * as Google from 'expo-auth-session/providers/google';
import { ApiError, ApiService, type Session } from '../api/ApiService';
import { authErrorMessage } from './validation';
import { config, googleConfigured } from '../config';

WebBrowser.maybeCompleteAuthSession();

export interface AppUser {
  name: string;
  email: string;
  photoUrl?: string;
}

interface AuthValue {
  user: AppUser | null;
  signedIn: boolean;
  /** Google (mock mode only). Resolves true when signed in, false when cancelled or failed. */
  signIn: () => Promise<boolean>;
  /** Email + password. Resolves null when signed in, else a message for the form. */
  signInWithPassword: (email: string, password: string) => Promise<string | null>;
  /** Create the account, then sign in. Resolves null when signed in, else a message. */
  register: (email: string, password: string, displayName: string) => Promise<string | null>;
  /** Google sign-in is usable (in-app mock only: no backend has POST /auth/sso). */
  googleAvailable: boolean;
  signOut: () => Promise<void>;
  /** Call when the backend says the session is no longer valid (401). */
  sessionEnded: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

const STORE_KEY = 'kotasiaga.session';

function decodeIdToken(idToken: string): AppUser | null {
  try {
    const part = idToken.split('.')[1];
    const json = JSON.parse(globalThis.atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return { name: json.name ?? 'Warga', email: json.email ?? '', photoUrl: json.picture };
  } catch {
    return null;
  }
}

type PromptFn = () => Promise<string | null>;

/** Only mounted when client IDs exist: the Google hook throws without them. */
function GoogleBridge({ onReady }: { onReady: (prompt: PromptFn) => void }) {
  const [request, , promptAsync] = Google.useIdTokenAuthRequest({
    androidClientId: config.google.androidClientId,
    iosClientId: config.google.iosClientId,
    webClientId: config.google.webClientId,
    selectAccount: true,
  });
  useEffect(() => {
    if (!request) return;
    onReady(async () => {
      const res = await promptAsync();
      if (res.type !== 'success') return null;
      return (res.params?.id_token as string | undefined) ?? null;
    });
  }, [request, promptAsync, onReady]);
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const prompt = useRef<PromptFn | null>(null);
  // Persist only against a real backend; the in-app mock forgets tokens on reload.
  const persist = !ApiService.isMock;

  const userRef = useRef(user);
  userRef.current = user;
  const save = useCallback(
    (session: Session, u: AppUser) => {
      if (persist) SecureStore.setItemAsync(STORE_KEY, JSON.stringify({ session, user: u })).catch(() => undefined);
    },
    [persist],
  );

  useEffect(() => {
    if (!persist) return;
    SecureStore.getItemAsync(STORE_KEY)
      .then((raw) => {
        if (!raw) return;
        const s = JSON.parse(raw) as { session?: Session; user: AppUser };
        if (!s.session?.access_token) return;
        ApiService.setSession(s.session);
        setUser(s.user);
      })
      .catch(() => undefined);
  }, [persist]);

  // Refreshed tokens are saved; a refused refresh ends the session.
  useEffect(
    () =>
      ApiService.onSession((session) => {
        if (!session) {
          setUser(null);
          if (persist) SecureStore.deleteItemAsync(STORE_KEY).catch(() => undefined);
        } else if (userRef.current) save(session, userRef.current);
      }) as () => void,
    [persist, save],
  );

  const signInWithPassword = useCallback(
    async (email: string, password: string) => {
      try {
        const t = await ApiService.login({ email: email.trim().toLowerCase(), password });
        const u: AppUser = { name: t.user?.display_name || 'Warga', email: t.user?.email ?? email.trim() };
        setUser(u);
        save({ access_token: t.access_token, refresh_token: t.refresh_token }, u);
        return null;
      } catch (e) {
        return authErrorMessage(e instanceof ApiError ? e.code : undefined);
      }
    },
    [save],
  );

  const register = useCallback(
    async (email: string, password: string, displayName: string) => {
      try {
        await ApiService.register({ email: email.trim().toLowerCase(), password, display_name: displayName.trim() });
      } catch (e) {
        return authErrorMessage(e instanceof ApiError ? e.code : undefined);
      }
      return signInWithPassword(email, password);
    },
    [signInWithPassword],
  );

  const signIn = useCallback(async () => {
    try {
      let idToken: string | null;
      let profile: AppUser | null;
      if (googleConfigured) {
        if (!prompt.current) return false;
        idToken = await prompt.current();
        if (!idToken) return false; // cancelled: nothing lost
        profile = decodeIdToken(idToken);
      } else {
        // Simulated Google window. Test account only (AGENTS.md rule 8).
        await new Promise((r) => setTimeout(r, 600));
        idToken = 'mock-google-id-token';
        profile = { name: 'Warga Uji', email: 'warga.uji@example.com' };
      }
      const token = await ApiService.authSso(idToken);
      const session = { access_token: token.access_token, refresh_token: token.refresh_token };
      ApiService.setSession(session);
      const u = profile ?? { name: 'Warga', email: '' };
      setUser(u);
      save(session, u);
      return true;
    } catch {
      return false;
    }
  }, [save]);

  const clear = useCallback(() => {
    ApiService.setSession(null);
    setUser(null);
    if (persist) SecureStore.deleteItemAsync(STORE_KEY).catch(() => undefined);
  }, [persist]);

  const signOut = useCallback(async () => {
    await ApiService.logout();
    clear();
  }, [clear]);

  const value = useMemo<AuthValue>(
    () => ({ user, signedIn: !!user, signIn, signInWithPassword, register, googleAvailable: ApiService.isMock, signOut, sessionEnded: clear }),
    [user, signIn, signInWithPassword, register, signOut, clear],
  );

  const onReady = useCallback((p: PromptFn) => {
    prompt.current = p;
  }, []);

  return (
    <AuthContext.Provider value={value}>
      {googleConfigured ? <GoogleBridge onReady={onReady} /> : null}
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
