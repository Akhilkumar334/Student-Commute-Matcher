import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type ConfirmationResult,
} from "firebase/auth";

const DEV_TOKEN_KEY = "commutex_auth_token";

export function stripOuterQuotes(value?: string): string {
  const trimmed = (value ?? "").trim();
  if (
    trimmed.length >= 2 &&
    trimmed[0] === trimmed[trimmed.length - 1] &&
    (trimmed[0] === '"' || trimmed[0] === "'")
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

const firebaseConfig = {
  apiKey: stripOuterQuotes(import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain: stripOuterQuotes(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: stripOuterQuotes(import.meta.env.VITE_FIREBASE_PROJECT_ID),
  storageBucket: stripOuterQuotes(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: stripOuterQuotes(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
  appId: stripOuterQuotes(import.meta.env.VITE_FIREBASE_APP_ID),
  measurementId: stripOuterQuotes(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID),
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

const rawDevMode = stripOuterQuotes(import.meta.env.VITE_AUTH_DEV_MODE).toLowerCase();
export const isDevAuthEnabled =
  rawDevMode === "true" || (!import.meta.env.PROD && rawDevMode !== "false");

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let recaptchaInstance: RecaptchaVerifier | null = null;

function getFirebaseAuth(): Auth | null {
  if (!isFirebaseConfigured) return null;
  if (!appInstance) {
    appInstance = initializeApp(firebaseConfig);
    if (typeof window !== "undefined" && firebaseConfig.measurementId) {
      void import("firebase/analytics").then(async ({ getAnalytics, isSupported }) => {
        if ((await isSupported()) && appInstance) {
          getAnalytics(appInstance);
        }
      });
    }
  }
  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
  return authInstance;
}

function getFirebaseErrorCode(err: unknown): string {
  if (typeof err === "object" && err !== null && "code" in err) {
    return String((err as { code: unknown }).code);
  }
  return "";
}

export function formatFirebaseAuthError(err: unknown, fallback: string): string {
  const code = getFirebaseErrorCode(err);
  const host = typeof window !== "undefined" ? window.location.hostname : "";

  switch (code) {
    case "auth/unauthorized-domain":
      return `Domain "${host}" is not authorized in Firebase Authentication. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains${host === "127.0.0.1" ? " (or open http://localhost:8443 instead)" : ""}.`;
    case "auth/popup-blocked":
      return "Sign-in popup was blocked by your browser. Allow popups for this site and try again.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Sign-in popup was closed before completing authentication.";
    case "auth/invalid-app-credential":
    case "auth/captcha-check-failed":
      return `Phone verification reCAPTCHA check failed${host ? ` on "${host}"` : ""}. Ensure this domain is in Firebase Authorized Domains and reCAPTCHA is not blocked.`;
    case "auth/billing-not-enabled":
    case "auth/quota-exceeded":
      return "SMS verification quota or billing is not active on this Firebase project.";
    case "auth/operation-not-allowed":
      return "This sign-in provider is disabled in Firebase Console.";
    case "auth/too-many-requests":
      return "Too many verification attempts. Please wait a moment and try again.";
    case "auth/invalid-phone-number":
      return "Enter a valid mobile number with country code (e.g. +91 9876543210).";
    case "auth/invalid-verification-code":
      return "The 6-digit verification code is incorrect. Please check and try again.";
    case "auth/code-expired":
      return "The verification code has expired. Request a new code.";
    case "auth/invalid-api-key":
      return "Firebase API key is invalid. Check VITE_FIREBASE_API_KEY configuration.";
    default:
      return err instanceof Error ? err.message : fallback;
  }
}

function resetRecaptcha(recaptchaContainerId?: string): void {
  if (recaptchaInstance) {
    try {
      recaptchaInstance.clear();
    } catch {
      // Ignore cleanup errors on already-destroyed widgets
    }
    recaptchaInstance = null;
  }
  if (recaptchaContainerId && typeof document !== "undefined") {
    const container = document.getElementById(recaptchaContainerId);
    if (container) {
      container.innerHTML = "";
    }
  }
}

export function getStoredToken(): string | null {
  return window.localStorage.getItem(DEV_TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    window.localStorage.setItem(DEV_TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(DEV_TOKEN_KEY);
  }
}

export async function getFreshAuthToken(): Promise<string | null> {
  const auth = getFirebaseAuth();
  if (auth) {
    await auth.authStateReady();
    if (auth.currentUser) {
      return auth.currentUser.getIdToken();
    }
  }
  return getStoredToken();
}

export async function completeRedirectSignIn(): Promise<"google" | "phone" | null> {
  const auth = getFirebaseAuth();
  if (!auth) return null;
  const result = await getRedirectResult(auth);
  if (!result?.user) return null;
  const idToken = await result.user.getIdToken();
  setStoredToken(idToken);
  const providerId = result.providerId ?? result.user.providerData[0]?.providerId ?? "";
  return providerId.includes("phone") ? "phone" : "google";
}

export async function authenticateWithGoogle(): Promise<string | null> {
  const auth = getFirebaseAuth();
  if (auth) {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      const cred = await signInWithPopup(auth, provider);
      const idToken = await cred.user.getIdToken();
      setStoredToken(idToken);
      return idToken;
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (
        code === "auth/popup-blocked" ||
        code === "auth/operation-not-supported-in-this-environment"
      ) {
        await signInWithRedirect(auth, provider);
        return null;
      }
      throw new Error(formatFirebaseAuthError(err, "Google sign-in failed."));
    }
  }
  if (!isDevAuthEnabled) {
    throw new Error("Firebase Google authentication is not configured.");
  }
  const devToken = "dev:google:aditya.sharma@rbu.ac.in";
  setStoredToken(devToken);
  return devToken;
}

export async function startPhoneOtp(
  phoneE164: string,
  recaptchaContainerId: string
): Promise<{ confirmation: ConfirmationResult | null; isDevMode: boolean }> {
  const auth = getFirebaseAuth();
  if (auth) {
    resetRecaptcha(recaptchaContainerId);
    const hostEl = document.getElementById(recaptchaContainerId);
    if (!hostEl) {
      throw new Error("reCAPTCHA container element is missing from the page.");
    }
    // Mount a fresh inner node every attempt because Firebase's invisible RecaptchaVerifier.clear()
    // does not remove child nodes from the container, which breaks retries.
    const widgetEl = document.createElement("div");
    hostEl.appendChild(widgetEl);

    recaptchaInstance = new RecaptchaVerifier(auth, widgetEl, {
      size: "invisible",
      "expired-callback": () => resetRecaptcha(recaptchaContainerId),
      "error-callback": () => resetRecaptcha(recaptchaContainerId),
    });

    try {
      const confirmation = await signInWithPhoneNumber(auth, phoneE164, recaptchaInstance);
      return { confirmation, isDevMode: false };
    } catch (err) {
      resetRecaptcha(recaptchaContainerId);
      throw new Error(formatFirebaseAuthError(err, "Could not send verification code."));
    }
  }
  if (!isDevAuthEnabled) {
    throw new Error("Firebase Phone authentication is not configured.");
  }
  return { confirmation: null, isDevMode: true };
}

export async function verifyPhoneOtp(
  phoneE164: string,
  otpCode: string,
  confirmation: ConfirmationResult | null
): Promise<string> {
  if (confirmation) {
    try {
      const cred = await confirmation.confirm(otpCode);
      const idToken = await cred.user.getIdToken();
      setStoredToken(idToken);
      return idToken;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err, "Invalid verification code."));
    }
  }
  if (!isDevAuthEnabled) {
    throw new Error("OTP session missing.");
  }
  const devToken = `dev:phone:${phoneE164}`;
  setStoredToken(devToken);
  return devToken;
}

export async function logoutSession(): Promise<void> {
  resetRecaptcha();
  const auth = getFirebaseAuth();
  if (auth) {
    await signOut(auth);
  }
  setStoredToken(null);
}
