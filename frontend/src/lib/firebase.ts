import { getAnalytics, isSupported as isAnalyticsSupported } from "firebase/analytics";
import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  type Auth,
  type ConfirmationResult,
} from "firebase/auth";

const DEV_TOKEN_KEY = "commutex_auth_token";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

export const isDevAuthEnabled = import.meta.env.VITE_AUTH_DEV_MODE !== "false";

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let recaptchaInstance: RecaptchaVerifier | null = null;

function getFirebaseAuth(): Auth | null {
  if (!isFirebaseConfigured) return null;
  if (!appInstance) {
    appInstance = initializeApp(firebaseConfig);
    if (typeof window !== "undefined" && firebaseConfig.measurementId) {
      void isAnalyticsSupported().then((ok) => {
        if (ok && appInstance) getAnalytics(appInstance);
      });
    }
  }
  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
  return authInstance;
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
  if (auth?.currentUser) {
    const fresh = await auth.currentUser.getIdToken();
    setStoredToken(fresh);
    return fresh;
  }
  return getStoredToken();
}

export async function authenticateWithGoogle(): Promise<string> {
  const auth = getFirebaseAuth();
  if (auth) {
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(auth, provider);
    const idToken = await cred.user.getIdToken();
    setStoredToken(idToken);
    return idToken;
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
    if (recaptchaInstance) {
      recaptchaInstance.clear();
      recaptchaInstance = null;
    }
    recaptchaInstance = new RecaptchaVerifier(auth, recaptchaContainerId, {
      size: "invisible",
    });
    const confirmation = await signInWithPhoneNumber(auth, phoneE164, recaptchaInstance);
    return { confirmation, isDevMode: false };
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
    const cred = await confirmation.confirm(otpCode);
    const idToken = await cred.user.getIdToken();
    setStoredToken(idToken);
    return idToken;
  }
  if (!isDevAuthEnabled) {
    throw new Error("OTP session missing.");
  }
  const devToken = `dev:phone:${phoneE164}`;
  setStoredToken(devToken);
  return devToken;
}

export async function logoutSession(): Promise<void> {
  const auth = getFirebaseAuth();
  if (auth) {
    await signOut(auth);
  }
  setStoredToken(null);
}
