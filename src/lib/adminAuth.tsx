import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import {
  User,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, onSnapshot, setDoc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { AdminAccount, AdminAuditEntry, AdminRole } from '../types';
import { ADMIN_CONFIG_DOC_ID } from './volunteerUtils';

// Primary club Superadmin (Michael W. Hansen) — always retains non-removable superadmin access
export const PRIMARY_OWNER_EMAIL = 'fcs11p@fcskanderborg.dk';
export const PRIMARY_OWNER_NAME = 'Michael W. Hansen';

// Secondary bootstrap email so existing workspace owner is not locked out before adding other accounts
const BOOTSTRAP_SECONDARY_SUPERADMIN_EMAIL = 'mikewilken@gmail.com';

export function getAdminRoleLabel(role: AdminRole): string {
  switch (role) {
    case 'superadmin':
      return 'Superadmin';
    case 'admin':
      return 'Global Admin';
    case 'event_admin':
      return 'Arrangements-admin';
    default:
      return 'Admin';
  }
}

interface AdminConfigDoc {
  isSystemConfig: true;
  name: string;
  createdAt: string;
  admins: AdminAccount[];
  auditLog: AdminAuditEntry[];
}

interface AdminAuthContextValue {
  user: User | null;
  authReady: boolean;
  configLoading: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isGlobalAdmin: boolean;
  isEventAdmin: boolean;
  canManageEvents: boolean;
  canManageAdmins: boolean;
  canAccessEvent: (eventId?: string) => boolean;
  currentAdmin: AdminAccount | null;
  admins: AdminAccount[];
  auditLog: AdminAuditEntry[];
  authError: string;
  signInWithGoogle: () => Promise<void>;
  signOutAdmin: () => Promise<void>;
  addAdmin: (email: string, name: string, role: AdminRole, allowedEventIds?: string[]) => Promise<void>;
  removeAdmin: (email: string) => Promise<void>;
  updateAdminRole: (email: string, role: AdminRole, allowedEventIds?: string[]) => Promise<void>;
  logAdminAction: (action: string, target?: string) => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function defaultPrimarySuperAdmin(): AdminAccount {
  return {
    email: PRIMARY_OWNER_EMAIL,
    name: PRIMARY_OWNER_NAME,
    role: 'superadmin',
    addedBy: 'system',
    addedAt: new Date().toISOString(),
  };
}

function defaultBootstrapAdmins(): AdminAccount[] {
  const now = new Date().toISOString();
  return [
    defaultPrimarySuperAdmin(),
    {
      email: BOOTSTRAP_SECONDARY_SUPERADMIN_EMAIL,
      name: PRIMARY_OWNER_NAME,
      role: 'superadmin',
      addedBy: 'system',
      addedAt: now,
    },
  ];
}

function ensurePrimarySuperAdmin(loaded: AdminAccount[]): AdminAccount[] {
  const idx = loaded.findIndex((a) => normalizeEmail(a.email) === PRIMARY_OWNER_EMAIL);
  if (idx === -1) {
    return [defaultPrimarySuperAdmin(), ...loaded];
  }
  const existing = loaded[idx];
  const updatedPrimary: AdminAccount = {
    ...existing,
    email: PRIMARY_OWNER_EMAIL,
    name: existing.name && existing.name !== 'Hovedadministrator' ? existing.name : PRIMARY_OWNER_NAME,
    role: 'superadmin',
  };
  const copy = [...loaded];
  copy[idx] = updatedPrimary;
  return copy;
}

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [configLoading, setConfigLoading] = useState(false);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [auditLog, setAuditLog] = useState<AdminAuditEntry[]>([]);
  const [authError, setAuthError] = useState('');

  // Clear legacy insecure localStorage PIN auth flag
  useEffect(() => {
    try {
      localStorage.removeItem('adminPinAuth');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Only subscribe to admin config doc once a user is signed in with Google
  useEffect(() => {
    if (!user) {
      setAdmins([]);
      setAuditLog([]);
      setConfigLoading(false);
      return;
    }

    setConfigLoading(true);
    const configRef = doc(db, 'events', ADMIN_CONFIG_DOC_ID);

    const unsub = onSnapshot(
      configRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<AdminConfigDoc>;
          const loadedAdmins = Array.isArray(data.admins) ? data.admins : [];
          const normalizedAdmins = ensurePrimarySuperAdmin(loadedAdmins);
          setAdmins(normalizedAdmins);
          setAuditLog(Array.isArray(data.auditLog) ? data.auditLog : []);

          // Persist primary superadmin upgrade seamlessly if missing in existing doc
          const hadPrimary = loadedAdmins.some(
            (a) =>
              normalizeEmail(a.email) === PRIMARY_OWNER_EMAIL &&
              a.role === 'superadmin' &&
              a.name === PRIMARY_OWNER_NAME
          );
          const signedInNorm = normalizeEmail(user.email || '');
          if (
            !hadPrimary &&
            (signedInNorm === PRIMARY_OWNER_EMAIL ||
              signedInNorm === BOOTSTRAP_SECONDARY_SUPERADMIN_EMAIL)
          ) {
            setDoc(
              configRef,
              {
                isSystemConfig: true,
                name: '__system_admin_config__',
                admins: normalizedAdmins,
              },
              { merge: true }
            ).catch((err) => console.error('Kunne ikke opdatere primær superadmin:', err));
          }
        } else {
          const initialAdmins = defaultBootstrapAdmins();
          setAdmins(initialAdmins);
          setAuditLog([]);
          const signedInNorm = normalizeEmail(user.email || '');
          if (
            signedInNorm === PRIMARY_OWNER_EMAIL ||
            signedInNorm === BOOTSTRAP_SECONDARY_SUPERADMIN_EMAIL
          ) {
            const initialDoc: AdminConfigDoc = {
              isSystemConfig: true,
              name: '__system_admin_config__',
              createdAt: new Date().toISOString(),
              admins: initialAdmins,
              auditLog: [],
            };
            setDoc(configRef, initialDoc, { merge: true }).catch((err) =>
              console.error('Kunne ikke oprette admin-konfiguration:', err)
            );
          }
        }
        setConfigLoading(false);
      },
      (err) => {
        console.error('Fejl ved hentning af admin-konfiguration:', err);
        setConfigLoading(false);
      }
    );

    return unsub;
  }, [user]);

  const userEmail = normalizeEmail(user?.email || '');

  const currentAdmin = useMemo(() => {
    if (!user || !userEmail) return null;
    const found = admins.find((a) => normalizeEmail(a.email) === userEmail);
    if (found) return found;
    if (userEmail === PRIMARY_OWNER_EMAIL) {
      return defaultPrimarySuperAdmin();
    }
    return null;
  }, [user, userEmail, admins]);

  const isAdmin = Boolean(currentAdmin);
  const isSuperAdmin = Boolean(
    currentAdmin && (currentAdmin.role === 'superadmin' || userEmail === PRIMARY_OWNER_EMAIL)
  );
  const isGlobalAdmin = Boolean(
    currentAdmin &&
      (currentAdmin.role === 'superadmin' ||
        currentAdmin.role === 'admin' ||
        userEmail === PRIMARY_OWNER_EMAIL)
  );
  const isEventAdmin = Boolean(currentAdmin && currentAdmin.role === 'event_admin' && !isSuperAdmin);
  const canManageEvents = isGlobalAdmin;
  const canManageAdmins = isSuperAdmin;

  const canAccessEvent = useCallback(
    (eventId?: string) => {
      if (!currentAdmin) return false;
      if (isGlobalAdmin) return true;
      if (!eventId) return false;
      return Array.isArray(currentAdmin.allowedEventIds) && currentAdmin.allowedEventIds.includes(eventId);
    },
    [currentAdmin, isGlobalAdmin]
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError('');
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user') {
        setAuthError('Login-vinduet blev lukket før login blev gennemført.');
      } else if (err?.code === 'auth/popup-blocked') {
        setAuthError('Browseren blokerede login-vinduet. Tillad popups for denne side og prøv igen.');
      } else {
        console.error('Google login fejl:', err);
        setAuthError('Kunne ikke logge ind med Google. Prøv igen.');
      }
    }
  }, []);

  const signOutAdmin = useCallback(async () => {
    setAuthError('');
    await signOut(auth);
  }, []);

  const logAdminAction = useCallback(
    async (action: string, target?: string) => {
      if (!user || !currentAdmin) return;
      try {
        const configRef = doc(db, 'events', ADMIN_CONFIG_DOC_ID);
        const snap = await getDoc(configRef);
        const existing = snap.exists() ? (snap.data() as Partial<AdminConfigDoc>) : {};
        const currentLog = Array.isArray(existing.auditLog) ? existing.auditLog : [];
        const currentAdmins =
          Array.isArray(existing.admins) && existing.admins.length > 0
            ? ensurePrimarySuperAdmin(existing.admins)
            : admins.length > 0
              ? ensurePrimarySuperAdmin(admins)
              : defaultBootstrapAdmins();

        const newEntry: AdminAuditEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          actorEmail: currentAdmin.email,
          actorName: currentAdmin.name || user.displayName || currentAdmin.email,
          action,
          target: target || '',
          timestamp: new Date().toISOString(),
        };

        const nextLog = [newEntry, ...currentLog].slice(0, 120);

        await setDoc(
          configRef,
          {
            isSystemConfig: true,
            name: '__system_admin_config__',
            createdAt: existing.createdAt || new Date().toISOString(),
            admins: currentAdmins,
            auditLog: nextLog,
          },
          { merge: true }
        );
      } catch (err) {
        console.error('Kunne ikke skrive aktivitetslog:', err);
      }
    },
    [user, currentAdmin, admins]
  );

  const addAdmin = useCallback(
    async (emailRaw: string, nameRaw: string, role: AdminRole, allowedEventIds?: string[]) => {
      if (!isSuperAdmin || !currentAdmin) {
        throw new Error('Kun Superadmins kan oprette nye admin-konti.');
      }
      const email = normalizeEmail(emailRaw);
      const name = nameRaw.trim() || email.split('@')[0];
      if (!email || !email.includes('@') || !email.includes('.')) {
        throw new Error('Indtast en gyldig Google-mailadresse.');
      }
      if (admins.some((a) => normalizeEmail(a.email) === email)) {
        throw new Error('Denne e-mail har allerede admin-adgang.');
      }

      const cleanEventIds =
        role === 'event_admin'
          ? Array.from(new Set((allowedEventIds || []).filter(Boolean)))
          : [];

      if (role === 'event_admin' && cleanEventIds.length === 0) {
        throw new Error('Vælg mindst ét arrangement til en Arrangements-admin.');
      }

      const newAccount: AdminAccount = {
        email,
        name,
        role,
        ...(role === 'event_admin' ? { allowedEventIds: cleanEventIds } : {}),
        addedBy: currentAdmin.name || currentAdmin.email,
        addedAt: new Date().toISOString(),
      };

      const configRef = doc(db, 'events', ADMIN_CONFIG_DOC_ID);
      const nextAdmins = ensurePrimarySuperAdmin([...admins, newAccount]);
      const roleDesc =
        role === 'event_admin'
          ? `${getAdminRoleLabel(role)} (${cleanEventIds.length} ${cleanEventIds.length === 1 ? 'arrangement' : 'arrangementer'})`
          : getAdminRoleLabel(role);

      const newEntry: AdminAuditEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        actorEmail: currentAdmin.email,
        actorName: currentAdmin.name || user?.displayName || currentAdmin.email,
        action: `Tilføjede ${roleDesc}`,
        target: `${name} (${email})`,
        timestamp: new Date().toISOString(),
      };

      await setDoc(
        configRef,
        {
          isSystemConfig: true,
          name: '__system_admin_config__',
          createdAt: new Date().toISOString(),
          admins: nextAdmins,
          auditLog: [newEntry, ...auditLog].slice(0, 120),
        },
        { merge: true }
      );
    },
    [isSuperAdmin, currentAdmin, admins, auditLog, user]
  );

  const removeAdmin = useCallback(
    async (emailRaw: string) => {
      if (!isSuperAdmin || !currentAdmin) {
        throw new Error('Kun Superadmins kan fjerne admin-konti.');
      }
      const email = normalizeEmail(emailRaw);
      if (email === PRIMARY_OWNER_EMAIL) {
        throw new Error(`Den primære Superadmin (${PRIMARY_OWNER_NAME}) kan ikke fjernes.`);
      }
      if (email === normalizeEmail(currentAdmin.email)) {
        throw new Error('Du kan ikke fjerne din egen admin-adgang.');
      }

      const target = admins.find((a) => normalizeEmail(a.email) === email);
      const nextAdmins = ensurePrimarySuperAdmin(
        admins.filter((a) => normalizeEmail(a.email) !== email)
      );
      const configRef = doc(db, 'events', ADMIN_CONFIG_DOC_ID);
      const newEntry: AdminAuditEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        actorEmail: currentAdmin.email,
        actorName: currentAdmin.name || user?.displayName || currentAdmin.email,
        action: 'Fjernede admin-adgang',
        target: target ? `${target.name} (${email})` : email,
        timestamp: new Date().toISOString(),
      };

      await setDoc(
        configRef,
        {
          isSystemConfig: true,
          name: '__system_admin_config__',
          admins: nextAdmins,
          auditLog: [newEntry, ...auditLog].slice(0, 120),
        },
        { merge: true }
      );
    },
    [isSuperAdmin, currentAdmin, admins, auditLog, user]
  );

  const updateAdminRole = useCallback(
    async (emailRaw: string, role: AdminRole, allowedEventIds?: string[]) => {
      if (!isSuperAdmin || !currentAdmin) {
        throw new Error('Kun Superadmins kan ændre roller og rettigheder.');
      }
      const email = normalizeEmail(emailRaw);
      if (email === PRIMARY_OWNER_EMAIL && role !== 'superadmin') {
        throw new Error(`Den primære Superadmin (${PRIMARY_OWNER_NAME}) skal forblive Superadmin.`);
      }

      const cleanEventIds =
        role === 'event_admin'
          ? Array.from(new Set((allowedEventIds || []).filter(Boolean)))
          : [];

      if (role === 'event_admin' && cleanEventIds.length === 0) {
        throw new Error('Vælg mindst ét arrangement til en Arrangements-admin.');
      }

      const nextAdmins = ensurePrimarySuperAdmin(
        admins.map((a) => {
          if (normalizeEmail(a.email) !== email) return a;
          const updated: AdminAccount = {
            email: a.email,
            name: a.name,
            role,
            addedBy: a.addedBy,
            addedAt: a.addedAt,
          };
          if (role === 'event_admin') {
            updated.allowedEventIds = cleanEventIds;
          }
          return updated;
        })
      );

      const configRef = doc(db, 'events', ADMIN_CONFIG_DOC_ID);
      const roleDesc =
        role === 'event_admin'
          ? `${getAdminRoleLabel(role)} (${cleanEventIds.length} ${cleanEventIds.length === 1 ? 'arrangement' : 'arrangementer'})`
          : getAdminRoleLabel(role);

      const newEntry: AdminAuditEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        actorEmail: currentAdmin.email,
        actorName: currentAdmin.name || user?.displayName || currentAdmin.email,
        action: `Opdaterede adgang til ${roleDesc}`,
        target: email,
        timestamp: new Date().toISOString(),
      };

      await setDoc(
        configRef,
        {
          isSystemConfig: true,
          name: '__system_admin_config__',
          admins: nextAdmins,
          auditLog: [newEntry, ...auditLog].slice(0, 120),
        },
        { merge: true }
      );
    },
    [isSuperAdmin, currentAdmin, admins, auditLog, user]
  );

  const value: AdminAuthContextValue = {
    user,
    authReady,
    configLoading,
    isAdmin,
    isSuperAdmin,
    isGlobalAdmin,
    isEventAdmin,
    canManageEvents,
    canManageAdmins,
    canAccessEvent,
    currentAdmin,
    admins,
    auditLog,
    authError,
    signInWithGoogle,
    signOutAdmin,
    addAdmin,
    removeAdmin,
    updateAdminRole,
    logAdminAction,
  };

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth skal bruges inden i AdminAuthProvider');
  }
  return ctx;
}
