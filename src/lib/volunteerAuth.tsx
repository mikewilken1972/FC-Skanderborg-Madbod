import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth } from './firebase';

export function translateVolunteerAuthError(err: any): string {
  const code = err?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Der findes allerede en bruger med denne e-mail. Prøv at logge ind eller brug "Glemt adgangskode".';
    case 'auth/invalid-email':
      return 'Indtast venligst en gyldig e-mailadresse.';
    case 'auth/weak-password':
      return 'Adgangskoden skal være på mindst 6 tegn.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Forkert e-mail eller adgangskode. Tjek dine oplysninger eller brug "Glemt adgangskode".';
    case 'auth/too-many-requests':
      return 'For mange loginforsøg. Vent et øjeblik og prøv igen, eller nulstil din adgangskode.';
    case 'auth/popup-closed-by-user':
      return 'Google-login blev lukket før login var gennemført.';
    case 'auth/popup-blocked':
      return 'Browseren blokerede login-vinduet. Tillad popups for denne side og prøv igen.';
    case 'auth/account-exists-with-different-credential':
      return 'Denne e-mail er allerede tilknyttet en anden login-metode. Prøv at logge ind med den oprindelige metode.';
    case 'auth/operation-not-allowed':
      return 'E-mail/adgangskode-login skal aktiveres i Firebase Console (Authentication → Sign-in method → Email/Password). Du kan indtil da logge ind med Google.';
    case 'auth/network-request-failed':
      return 'Netværksfejl. Tjek din internetforbindelse og prøv igen.';
    default:
      return err?.message ? `Kunne ikke gennemføre login: ${err.message}` : 'Der opstod en fejl. Prøv igen.';
  }
}

interface VolunteerAuthContextValue {
  volunteerUser: User | null;
  authReady: boolean;
  displayName: string;
  providerLabel: string;
  signInWithGoogle: () => Promise<User>;
  signInWithEmail: (email: string, password: string) => Promise<User>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<User>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOutVolunteer: () => Promise<void>;
}

const VolunteerAuthContext = createContext<VolunteerAuthContextValue | null>(null);

export function VolunteerAuthProvider({ children }: { children: React.ReactNode }) {
  const [volunteerUser, setVolunteerUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [nameOverride, setNameOverride] = useState<string>('');

  useEffect(() => {
    auth.languageCode = 'da';
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setVolunteerUser(firebaseUser);
      setNameOverride(firebaseUser?.displayName || '');
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    if (cred.user.displayName) {
      setNameOverride(cred.user.displayName);
    }
    return cred.user;
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    if (cred.user.displayName) {
      setNameOverride(cred.user.displayName);
    }
    return cred.user;
  }, []);

  const registerWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const trimmedName = name.trim();
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (trimmedName) {
      await updateProfile(cred.user, { displayName: trimmedName });
      setNameOverride(trimmedName);
    }
    return cred.user;
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    auth.languageCode = 'da';
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const signOutVolunteer = useCallback(async () => {
    setNameOverride('');
    await signOut(auth);
  }, []);

  const displayName =
    nameOverride ||
    volunteerUser?.displayName ||
    (volunteerUser?.email ? volunteerUser.email.split('@')[0] : '');

  const providerIds = volunteerUser?.providerData?.map((p) => p.providerId) || [];
  const providerLabel = providerIds.includes('google.com')
    ? 'Google'
    : providerIds.includes('password')
      ? 'E-mail og adgangskode'
      : 'Konto';

  const value: VolunteerAuthContextValue = {
    volunteerUser,
    authReady,
    displayName,
    providerLabel,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    signOutVolunteer,
  };

  return (
    <VolunteerAuthContext.Provider value={value}>
      {children}
    </VolunteerAuthContext.Provider>
  );
}

export function useVolunteerAuth() {
  const ctx = useContext(VolunteerAuthContext);
  if (!ctx) {
    throw new Error('useVolunteerAuth skal bruges inden i VolunteerAuthProvider');
  }
  return ctx;
}
