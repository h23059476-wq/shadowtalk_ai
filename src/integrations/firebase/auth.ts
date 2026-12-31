/**
 * Firebase Auth → Supabase-style auth surface.
 * Keeps the app's existing `backend.auth.*` call sites working unchanged.
 */
import {
  GoogleAuthProvider,
  OAuthProvider,
  EmailAuthProvider,
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  getAdditionalUserInfo,
  getRedirectResult,
  linkWithCredential,
  linkWithPopup,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously as fbSignInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  unlink,
  updateEmail,
  updatePassword,
  updateProfile,
  verifyPasswordResetCode,
  type UserCredential,
} from 'firebase/auth';
import { fbAuth, functionsBaseUrl } from './app';
import { clearExplicitSignOut } from '../../lib/persistentAuth';
import { trackEvent } from '@/lib/ga4';
import { carryGuestDataToAccount } from '@/lib/accountHandoff';
import type { User as FbUser } from 'firebase/auth';
import {
  OAUTH_RETURN_KEY,
  clearPendingOAuthFlag,
  hasPendingOAuthFlag,
  setOAuthReturnDestination,
  setPendingOAuthFlag,
} from '../../lib/oauthReturn';

/**
 * GA4 sign_up — fires EXACTLY when a NEW non-anonymous user account exists:
 *   - email/password creation (signUp)
 *   - an OAuth sign-in where Firebase reports isNewUser (popup or redirect)
 *   - an anonymous → permanent upgrade (linkIdentity / linkWithEmailAndPassword)
 * It NEVER fires for anonymous guest sessions (instant access), session
 * restores, or repeat logins. Params carry the method enum only — no email,
 * no uid, no profile fields (PII contract: src/lib/ga4Privacy.ts).
 */
const trackSignUp = (method: string) => trackEvent('sign_up', { method });

/** 'google.com' → 'google', 'apple.com' → 'apple', 'password' → 'password'. */
const oauthMethodFromProviderId = (providerId?: string | null): string => {
  if (!providerId) return 'unknown';
  const base = providerId.split('.')[0].toLowerCase();
  return base || 'unknown';
};

/** isNewUser probe — analytics must never break auth, so it degrades to "no". */
const isNewUserCredential = (cred: UserCredential): boolean => {
  try {
    return getAdditionalUserInfo(cred)?.isNewUser === true;
  } catch {
    return false;
  }
};

export interface AdapterUser {
  id: string;
  email: string | null;
  is_anonymous: boolean;
  app_metadata: Record<string, any>;
  user_metadata: Record<string, any>;
  aud: string;
  created_at: string;
}

export interface AdapterSession {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  expires_at: number;
  user: AdapterUser;
}

/**
 * Ask the backend for the branded verification email (professional template).
 *
 * Returns true when the backend accepted delivery ("sent" via Resend or
 * "queued" in the mail collection). Returns false when anything went wrong —
 * the caller then falls back to Firebase's default sendEmailVerification()
 * so verification never dead-ends.
 */
async function sendBrandedVerificationEmail(user: FbUser, continueUrl: string): Promise<boolean> {
  if (!functionsBaseUrl) return false;
  try {
    const token = await user.getIdToken(true);
    const res = await fetch(`${functionsBaseUrl}/sendVerificationEmail`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ redirectTo: continueUrl }),
    });
    if (!res.ok) return false;
    const data: any = await res.json().catch(() => null);
    // Only "sent" means the branded email actually went out via Resend.
    // "queued" (no RESEND_API_KEY, no Trigger Email extension) or "failed"
    // would strand the user with no email — fall back to Firebase's default
    // sendEmailVerification() so verification never dead-ends.
    return data?.ok === true && data?.email_delivery === 'sent';
  } catch {
    return false;
  }
}

/**
 * Ask the backend for the branded password-reset email (professional template).
 *
 * Returns true ONLY when the backend confirmed actual delivery
 * (email_delivery === "sent" via Resend). "queued"/"throttled"/"failed" and any
 * network error fall back to Firebase's default sendPasswordResetEmail() so
 * the user always receives an email. Anti-enumeration stays intact either way:
 * the backend answers 200 for unknown addresses and the SDK swallows
 * user-not-found, so the UI's neutral copy remains true on every path.
 */
async function requestBrandedResetEmail(email: string, continueUrl: string): Promise<boolean> {
  if (!functionsBaseUrl) return false;
  try {
    const res = await fetch(`${functionsBaseUrl}/requestPasswordReset`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, redirectTo: continueUrl }),
    });
    if (!res.ok) return false;
    const data: any = await res.json().catch(() => null);
    return data?.ok === true && data?.email_delivery === 'sent';
  } catch {
    return false;
  }
}

function friendlyError(err: any): Error {
  const code: string = err?.code || '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'Unable to authenticate with these details. Check them or try another sign-in method.',
    'auth/wrong-password': 'Unable to authenticate with these details. Check them or try another sign-in method.',
    'auth/user-not-found': 'Unable to authenticate with these details. Check them or try another sign-in method.',
    'auth/email-already-in-use': 'Unable to authenticate with these details. Check them or try another sign-in method.',
    'auth/account-exists-with-different-credential': 'Unable to sign in with this provider. Try a sign-in method already connected to your account.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/too-many-requests': 'Too many attempts. Please try again in a few minutes.',
    'auth/operation-not-allowed':
      'This sign-in method is not enabled for the project yet.',
    'auth/unauthorized-domain':
      `Sign-in isn't allowed on ${typeof window !== 'undefined' ? window.location.hostname : 'this site'} yet. Add it under Firebase → Authentication → Settings → Authorized domains.`,
    'auth/popup-blocked':
      'Sign-in popup was blocked by your browser. Please allow popups for this site or try again.',
    'auth/popup-closed-by-user': 'Sign-in popup was closed before completing.',
    'auth/cancelled-popup-request': 'Sign-in was cancelled.',
    'auth/network-request-failed': 'Network error. Check your connection and try again.',
  };
  const e = new Error(map[code] || 'Authentication failed. Please try again.');
  (e as any).code = code;
  (e as any).status = code ? 400 : 500;
  return e;
}

function safeAuthContinueUrl(requested: string | undefined, fallbackPath: string): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const origin = window.location.origin;
  const fallback = new URL(fallbackPath, origin).toString();
  if (!requested) return fallback;
  try {
    const parsed = new URL(requested, origin);
    if (parsed.origin !== origin || !['/auth', '/chatbot'].includes(parsed.pathname)) return fallback;
    return parsed.toString();
  } catch {
    return fallback;
  }
}

export function toAdapterUser(u: FbUser | null): AdapterUser | null {
  if (!u) return null;
  return {
    id: u.uid,
    email: u.email,
    is_anonymous: u.isAnonymous,
    app_metadata: { provider: u.providerData?.[0]?.providerId || 'password' },
    user_metadata: {
      email: u.email,
      display_name: u.displayName || undefined,
      avatar_url: u.photoURL || undefined,
      email_verified: u.emailVerified,
    },
    aud: 'authenticated',
    created_at: u.metadata?.creationTime
      ? new Date(u.metadata.creationTime).toISOString()
      : new Date().toISOString(),
  };
}

async function toAdapterSession(u: FbUser | null): Promise<AdapterSession | null> {
  if (!u) return null;
  let token = '';
  let expiresAt = 0;
  try {
    const tokenResult = await u.getIdTokenResult();
    token = tokenResult.token;
    expiresAt = Math.floor(Date.parse(tokenResult.expirationTime) / 1000);
  } catch {
    /* offline */
  }
  return {
    access_token: token,
    refresh_token: u.refreshToken || '',
    token_type: 'bearer',
    expires_in: Math.max(0, expiresAt - Math.floor(Date.now() / 1000)),
    expires_at: expiresAt,
    user: toAdapterUser(u)!,
  };
}

/** Wait for the first auth state resolution so getSession() is reliable on boot. */
function currentUser(): Promise<FbUser | null> {
  const auth = fbAuth();
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(
      auth,
      (u) => {
        unsub();
        resolve(u);
      },
      () => {
        unsub();
        resolve(null);
      },
    );
  });
}

export function createAuthAdapter() {
  let redirectResultHandled = false;

  return {
    async getSession() {
      try {
        const session = await toAdapterSession(await currentUser());
        return { data: { session }, error: null };
      } catch (error: any) {
        return { data: { session: null }, error: friendlyError(error) };
      }
    },

    async getUser() {
      try {
        const user = toAdapterUser(await currentUser());
        return { data: { user }, error: null };
      } catch (error: any) {
        return { data: { user: null }, error: friendlyError(error) };
      }
    },

    async signInWithPassword({ email, password }: { email: string; password: string }) {
      try {
        const cred = await signInWithEmailAndPassword(fbAuth(), email, password);
        return {
          data: { user: toAdapterUser(cred.user), session: await toAdapterSession(cred.user) },
          error: null,
        };
      } catch (error: any) {
        return { data: { user: null, session: null }, error: friendlyError(error) };
      }
    },

    async signUp({
      email,
      password,
      options,
    }: {
      email: string;
      password: string;
      options?: { data?: Record<string, any>; emailRedirectTo?: string };
    }) {
      try {
        const cred = await createUserWithEmailAndPassword(fbAuth(), email, password);
        // GA4: a NEW non-anonymous account was just created (standard sign_up
        // funnel event — repeat logins go through signInWithPassword, which
        // never fires this).
        trackSignUp('password');
        const displayName = options?.data?.display_name || options?.data?.full_name;
        if (displayName) {
          try {
            await updateProfile(cred.user, { displayName });
          } catch {
            /* non-fatal */
          }
        }
        // Email verification is advisory; creation succeeds even if mail delivery fails.
        let verificationEmailSent = false;
        try {
          const actionCodeSettings = {
            url: safeAuthContinueUrl(options?.emailRedirectTo, '/auth?flow=verify-complete'),
            handleCodeInApp: false,
          };
          // Branded professional email first; Firebase's default template only
          // as fallback when the custom delivery fails.
          const brandedSent = await sendBrandedVerificationEmail(
            cred.user,
            actionCodeSettings.url as string,
          );
          if (!brandedSent) {
            await sendEmailVerification(cred.user, actionCodeSettings);
          }
          verificationEmailSent = true;
        } catch (verifyErr) {
          console.warn('[Firebase Auth] Email verification send failed:', verifyErr);
        }
        return {
          data: { user: toAdapterUser(cred.user), session: await toAdapterSession(cred.user), verificationEmailSent },
          error: null,
        };
      } catch (error: any) {
        return { data: { user: null, session: null }, error: friendlyError(error) };
      }
    },

    async signInAnonymously() {
      try {
        const cred = await fbSignInAnonymously(fbAuth());
        return {
          data: { user: toAdapterUser(cred.user), session: await toAdapterSession(cred.user) },
          error: null,
        };
      } catch (error: any) {
        return { data: { user: null, session: null }, error: friendlyError(error) };
      }
    },

    async signInWithOAuth({
      provider,
      options,
    }: {
      provider: string;
      options?: { redirectTo?: string; queryParams?: Record<string, string>; scopes?: string };
    }) {
      try {
        let p: GoogleAuthProvider | OAuthProvider;
        if (provider === 'google') {
          p = new GoogleAuthProvider();
          p.setCustomParameters({ prompt: 'select_account' });
        } else if (provider === 'apple') {
          p = new OAuthProvider('apple.com');
          p.addScope('email');
          p.addScope('name');
        } else {
          p = new OAuthProvider(provider.includes('.') ? provider : `${provider}.com`);
        }

        setPendingOAuthFlag();
        if (options?.redirectTo) setOAuthReturnDestination(options.redirectTo);

        // POPUP-FIRST: signInWithRedirect bounces through the authDomain (a
        // third-party origin), and on browsers that block or partition
        // third-party storage (Chrome M115+ cookie phaseout, Safari ITP,
        // Brave, incognito) the session is lost on the way back — the user
        // "completes" Google sign-in and lands on /auth still signed out.
        // The popup path returns the credential in-page via postMessage and
        // needs no cross-site storage at all. Redirect stays as the fallback
        // for environments where popups cannot be opened at all; its return
        // handoff is handled by onAuthStateChange + useOAuthReturnHandoff.
        let cred: UserCredential;
        try {
          // COOP-ISOLATED DOCUMENTS (e.g. /chatbot — cross-origin isolation is
          // what lets wllama multi-thread the offline model, see
          // CrossOriginIsolationGate): isolation severs the opener
          // relationship, so an OAuth popup would open but its credential
          // postMessage can NEVER reach this page — the user signs in inside
          // the popup and then hits a misleading "popup-closed-by-user".
          // signInWithRedirect is a full-page navigation and needs no opener
          // at all, so it is the CORRECT first choice here; its return
          // handoff is the same onAuthStateChange + useOAuthReturnHandoff
          // flow the popup-unavailable fallback below relies on.
          if (typeof window !== "undefined" && window.crossOriginIsolated === true) {
            await signInWithRedirect(fbAuth(), p);
            return {
              data: { provider, url: window.location.href, user: null, session: null },
              error: null,
            };
          }
          cred = await signInWithPopup(fbAuth(), p);
        } catch (popupError: any) {
          const code: string = popupError?.code || '';
          const popupUnavailable =
            code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment';
          if (!popupUnavailable) throw popupError;

          await signInWithRedirect(fbAuth(), p);
          return {
            data: { provider, url: window.location.href, user: null, session: null },
            error: null,
          };
        }

        // Popup succeeded — user and session are available immediately, so
        // the caller can navigate to the workspace without a page reload.
        // No redirect return will happen; drop the handoff state.
        clearPendingOAuthFlag();
        // GA4: first-time OAuth users are new sign-ups; returning users
        // (isNewUser === false) are repeat logins and stay silent.
        if (isNewUserCredential(cred)) trackSignUp(oauthMethodFromProviderId(provider));
        try {
          window.sessionStorage.removeItem(OAUTH_RETURN_KEY);
        } catch {
          /* storage unavailable — the stale destination is never consumed */
        }
        return {
          data: {
            provider,
            url: window.location.href,
            user: toAdapterUser(cred.user),
            session: await toAdapterSession(cred.user),
          },
          error: null,
        };
      } catch (error: any) {
        // Nothing left the page — clear the handoff state so the auth page
        // doesn't mistake the next visit for a return from Google.
        clearPendingOAuthFlag();
        return { data: { provider, url: '', user: null, session: null }, error: friendlyError(error) };
      }
    },

    async signOut() {
      try {
        await fbSignOut(fbAuth());
        return { error: null };
      } catch (error: any) {
        return { error: friendlyError(error) };
      }
    },

    async resetPasswordForEmail(email: string, options?: { redirectTo?: string }) {
      const continueUrl = safeAuthContinueUrl(options?.redirectTo, '/auth?flow=reset-complete');
      try {
        // Branded delivery first (Resend); Firebase's default template is the
        // guaranteed fallback whenever the backend can't confirm "sent".
        if (continueUrl && (await requestBrandedResetEmail(email, continueUrl))) {
          return { data: {}, error: null };
        }
        await sendPasswordResetEmail(fbAuth(), email, {
          url: continueUrl ?? `${window.location.origin}/auth?flow=reset-complete`,
          handleCodeInApp: false,
        });
        return { data: {}, error: null };
      } catch (error: any) {
        if (error?.code === 'auth/user-not-found') return { data: {}, error: null };
        return { data: null, error: friendlyError(error) };
      }
    },

    async verifyPasswordResetCode(code: string) {
      try {
        const email = await verifyPasswordResetCode(fbAuth(), code);
        return { data: { email }, error: null };
      } catch {
        return { data: null, error: new Error('This password reset link is invalid or has expired. Request a new link to continue.') };
      }
    },

    async confirmPasswordReset(code: string, password: string) {
      try {
        await confirmPasswordReset(fbAuth(), code, password);
        return { data: {}, error: null };
      } catch (error: any) {
        return { data: null, error: friendlyError(error) };
      }
    },

    async applyEmailVerificationCode(code: string) {
      try {
        await applyActionCode(fbAuth(), code);
        const user = fbAuth().currentUser;
        if (user) await reload(user);
        return { data: { user: toAdapterUser(user) }, error: null };
      } catch {
        return { data: null, error: new Error('This verification link is invalid or has expired. Sign in and request a new link.') };
      }
    },

    async reloadUser() {
      const user = fbAuth().currentUser;
      if (!user) return { data: { user: null }, error: null };
      try {
        await reload(user);
        return { data: { user: toAdapterUser(user) }, error: null };
      } catch (error: any) {
        return { data: { user: null }, error: friendlyError(error) };
      }
    },

    async updateUser(attrs: { email?: string; password?: string; data?: Record<string, any> }) {
      const user = fbAuth().currentUser;
      if (!user) return { data: { user: null }, error: new Error('Not signed in') };
      try {
        if (attrs.email) await updateEmail(user, attrs.email);
        if (attrs.password) await updatePassword(user, attrs.password);
        if (attrs.data) {
          await updateProfile(user, {
            displayName: attrs.data.display_name ?? attrs.data.full_name ?? user.displayName,
            photoURL: attrs.data.avatar_url ?? user.photoURL,
          });
        }
        return { data: { user: toAdapterUser(user) }, error: null };
      } catch (error: any) {
        return { data: { user: null }, error: friendlyError(error) };
      }
    },

    async setSession() {
      return { data: { session: await toAdapterSession(fbAuth().currentUser) }, error: null };
    },

    async refreshSession() {
      const user = fbAuth().currentUser;
      try {
        if (user) await user.getIdToken(true);
      } catch {
        /* ignore */
      }
      return { data: { session: await toAdapterSession(user) }, error: null };
    },

    onAuthStateChange(callback: (event: string, session: AdapterSession | null) => void) {
      const auth = fbAuth();
      const subscription = onAuthStateChanged(auth, async (u) => {
        const session = await toAdapterSession(u);
        callback(!u ? 'SIGNED_OUT' : 'SIGNED_IN', session);
      });

      // Handle OAuth redirect result. getRedirectResult() processes the
      // redirect callback and clears the redirect state from the URL.
      // Even if getRedirectResult fails (e.g., COOP interference),
      // onAuthStateChanged above will still fire with the signed-in user
      // because Firebase Auth persists the session in indexedDB.
      if (typeof window !== 'undefined' && !redirectResultHandled) {
        redirectResultHandled = true;
        void getRedirectResult(auth)
          .then(async (result) => {
            if (!result?.user) {
              // No redirect result — but check if there's a pending OAuth
              // flag AND the user is already signed in (Firebase may have
              // completed the sign-in internally without getRedirectResult
              // surfacing it).
              const pending = hasPendingOAuthFlag();
              if (pending) {
                clearPendingOAuthFlag();
                const currentUser = auth.currentUser;
                if (currentUser) {
                  const session = await toAdapterSession(currentUser);
                  callback('SIGNED_IN', session);
                }
              }
              return;
            }
            // Redirect completed successfully — clear the pending flag so a
            // later page load can't mistake the stale flag for a fresh
            // sign-in attempt (the previous code only cleared it on failure).
            clearPendingOAuthFlag();
            // GA4: the redirect flavour of the OAuth sign-up check — same
            // isNewUser semantics as the popup path above.
            if (isNewUserCredential(result)) {
              trackSignUp(oauthMethodFromProviderId(result.user.providerData?.[0]?.providerId));
            }
            const session = await toAdapterSession(result.user);
            callback('SIGNED_IN', session);
          })
          .catch((error: unknown) => {
            const message = friendlyError(error).message;
            console.error('[Firebase Auth] OAuth redirect sign-in failed:', error);
            // Even on error, try to recover — Firebase may have persisted
            // the session despite the getRedirectResult failure.
            const currentUser = auth.currentUser;
            if (currentUser) {
              toAdapterSession(currentUser).then((session) => {
                callback('SIGNED_IN', session);
              });
            }
            try {
              clearPendingOAuthFlag();
              window.sessionStorage.setItem('shadowtalk.firebase-auth-redirect-error', message);
            } catch {
              // The console error remains available if browser storage is disabled.
            }
            window.dispatchEvent(
              new CustomEvent('shadowtalk:firebase-auth-redirect-error', { detail: message }),
            );
          });
      }
      return {
        data: { subscription: { unsubscribe: subscription, id: 'firebase-auth' } },
        error: null,
      };
    },

    /**
     * Upgrade an anonymous (instant-access) account IN PLACE: attach an OAuth
     * identity (Google/Apple) to the CURRENT uid via linkWithPopup. Chats,
     * keys, settings and the profile all survive — no new account, no data
     * migration. If the chosen identity already owns a ShadowTalk account
     * (auth/credential-already-in-use), we sign in to it instead — the guest
     * account and its chats remain on this device, and the response says
     * upgraded:false so the UI can explain that honestly.
     */
    async linkIdentity({ provider, options }: { provider: string; options?: { redirectTo?: string } }) {
      try {
        const user = fbAuth().currentUser;
        if (!user) return { data: { provider, user: null, session: null }, error: new Error('Not signed in') };

        let p: GoogleAuthProvider | OAuthProvider;
        if (provider === 'google') {
          p = new GoogleAuthProvider();
          p.setCustomParameters({ prompt: 'select_account' });
        } else if (provider === 'apple') {
          p = new OAuthProvider('apple.com');
          p.addScope('email');
          p.addScope('name');
        } else {
          p = new OAuthProvider(provider.includes('.') ? provider : `${provider}.com`);
        }

        if (options?.redirectTo) setOAuthReturnDestination(options.redirectTo);

        try {
          const cred = await linkWithPopup(user, p);
          // GA4 (privacy-safe: provider enum only) — anonymous → permanent upgrade.
          trackEvent('account_linked', { method: provider === 'google' ? 'google' : provider.split('.')[0].toLowerCase() });
          // GA4: the upgrade IS the moment a new non-anonymous account is
          // created — the guest account had no real identity before this.
          trackSignUp(oauthMethodFromProviderId(provider));
          return {
            data: { provider, user: toAdapterUser(cred.user), session: await toAdapterSession(cred.user), upgraded: true },
            error: null,
          };
        } catch (linkError: any) {
          const code: string = linkError?.code || '';
          if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
            // The identity already has an account — sign in to it rather than
            // leaving the user stuck. Same popup-first reliability as
            // signInWithOAuth above.
            const guestUid = user.uid;
            const cred = await signInWithPopup(fbAuth(), p);
            clearExplicitSignOut();
            // The uid changed (guest → existing account). Carry the guest's
            // device-local data (BYOK keys, RAG index) across the switch —
            // best-effort, never blocks the sign-in. Firestore guest chats
            // stay under the guest uid (owner-only rules) — UI copy is honest
            // about that.
            void carryGuestDataToAccount(guestUid, cred.user.uid).catch(() => null);
            return {
              data: {
                provider,
                user: toAdapterUser(cred.user),
                session: await toAdapterSession(cred.user),
                upgraded: false,
                switchedToExistingAccount: true,
              },
              error: null,
            };
          }
          if (code === 'auth/provider-already-linked') {
            const fresh = fbAuth().currentUser;
            return {
              data: { provider, user: toAdapterUser(fresh), session: await toAdapterSession(fresh), upgraded: true },
              error: null,
            };
          }
          return { data: { provider, user: null, session: null }, error: friendlyError(linkError) };
        }
      } catch (error: any) {
        return { data: { provider, user: null, session: null }, error: friendlyError(error) };
      }
    },

    /**
     * Upgrade an anonymous account with email + password (same uid, zero data
     * loss). auth/email-already-in-use surfaces as an error so the UI can
     * point the user at normal sign-in instead of silently abandoning the
     * guest account.
     */
    async linkWithEmailAndPassword({ email, password }: { email: string; password: string }) {
      try {
        const user = fbAuth().currentUser;
        if (!user) return { data: { user: null, session: null }, error: new Error('Not signed in') };
        const credential = EmailAuthProvider.credential(email, password);
        const cred = await linkWithCredential(user, credential);
        // GA4 (privacy-safe: no identifying params) — anonymous → email upgrade.
        trackEvent('account_linked', { method: 'email' });
        // GA4: anonymous guest just gained a permanent (non-anonymous) account.
        trackSignUp('password');
        return {
          data: { user: toAdapterUser(cred.user), session: await toAdapterSession(cred.user), upgraded: true },
          error: null,
        };
      } catch (error: any) {
        return { data: { user: null, session: null }, error: friendlyError(error) };
      }
    },

    /** Detach an OAuth identity — refused while it is the only sign-in method. */
    async unlinkIdentity({ providerId }: { providerId: string }) {
      try {
        const user = fbAuth().currentUser;
        if (!user) return { data: { user: null }, error: new Error('Not signed in') };
        if (user.providerData.length <= 1) {
          return {
            data: { user: toAdapterUser(user) },
            error: new Error("This is your only sign-in method — add another one before removing it."),
          };
        }
        await unlink(user, providerId);
        return { data: { user: toAdapterUser(user) }, error: null };
      } catch (error: any) {
        return { data: { user: null }, error: friendlyError(error) };
      }
    },
    async sendEmailVerification(options?: { redirectTo?: string }) {
      const user = fbAuth().currentUser;
      if (!user) return { data: null, error: new Error('Not signed in') };
      try {
        const actionCodeSettings = {
          url: safeAuthContinueUrl(options?.redirectTo, '/auth?flow=verify-complete'),
          handleCodeInApp: false,
        };
        // Branded professional email first; Firebase's default template only
        // as fallback when the custom delivery fails.
        const brandedSent = await sendBrandedVerificationEmail(
          user,
          actionCodeSettings.url as string,
        );
        if (!brandedSent) {
          await sendEmailVerification(user, actionCodeSettings);
        }
        return { data: null, error: null };
      } catch (error: any) {
        return { data: null, error: friendlyError(error) };
      }
    },

    // Check if the current user's email is verified.
    isEmailVerified(): boolean {
      return fbAuth().currentUser?.emailVerified ?? false;
    },

    // Firebase MFA is enrolled through its own flow; expose safe no-ops.
    mfa: {
      challenge: async () => ({ data: null, error: null }),
      enroll: async () => ({
        data: { id: '', type: 'totp', totp: { qr_code: '', secret: '', uri: '' } },
        error: null,
      }),
      listFactors: async () => ({ data: { factors: [], next_page: null }, error: null }),
      unenroll: async () => ({ data: null, error: null }),
      verify: async () => ({ data: { data: null }, error: null }),
      getAuthenticatorAssuranceLevel: async () => ({
        data: { currentLevel: 'aal1', nextLevel: 'aal1' },
        error: null,
      }),
    },
  };
}
