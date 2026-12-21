import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  User,
} from 'lucide-react';
import { translateVolunteerAuthError, useVolunteerAuth } from '../lib/volunteerAuth';
import { useAdminAuth } from '../lib/adminAuth';

export type AuthMode = 'login' | 'register' | 'reset';

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.01c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.29 6.62l3.99 3.1c.95-2.85 3.6-4.97 6.72-4.97Z"
      />
    </svg>
  );
}

interface VolunteerAuthCardProps {
  initialMode?: AuthMode;
  onSuccess?: () => void;
  compact?: boolean;
}

export function VolunteerAuthCard({
  initialMode = 'login',
  onSuccess,
  compact = false,
}: VolunteerAuthCardProps) {
  const { signInWithGoogle, signInWithEmail, registerWithEmail, sendPasswordReset } =
    useVolunteerAuth();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busyGoogle, setBusyGoogle] = useState(false);
  const [busyForm, setBusyForm] = useState(false);
  const [error, setError] = useState('');
  const [resetSentTo, setResetSentTo] = useState('');

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError('');
    setResetSentTo('');
  };

  const handleGoogleAuth = async () => {
    setError('');
    setBusyGoogle(true);
    try {
      await signInWithGoogle();
      onSuccess?.();
    } catch (err) {
      setError(translateVolunteerAuthError(err));
    } finally {
      setBusyGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Indtast venligst en gyldig e-mailadresse.');
      return;
    }

    if (mode === 'reset') {
      setBusyForm(true);
      try {
        await sendPasswordReset(trimmedEmail);
        setResetSentTo(trimmedEmail);
      } catch (err) {
        setError(translateVolunteerAuthError(err));
      } finally {
        setBusyForm(false);
      }
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setError('Indtast venligst dit fulde navn.');
        return;
      }
      if (password.length < 6) {
        setError('Adgangskoden skal være på mindst 6 tegn.');
        return;
      }
      if (password !== confirmPassword) {
        setError('De to adgangskoder er ikke ens.');
        return;
      }

      setBusyForm(true);
      try {
        await registerWithEmail(name.trim(), trimmedEmail, password);
        onSuccess?.();
      } catch (err) {
        setError(translateVolunteerAuthError(err));
      } finally {
        setBusyForm(false);
      }
      return;
    }

    // Login mode
    if (!password) {
      setError('Indtast venligst din adgangskode.');
      return;
    }

    setBusyForm(true);
    try {
      await signInWithEmail(trimmedEmail, password);
      onSuccess?.();
    } catch (err) {
      setError(translateVolunteerAuthError(err));
    } finally {
      setBusyForm(false);
    }
  };

  const isDisabled = busyGoogle || busyForm;

  return (
    <div
      className={`bg-white border border-slate-200 rounded-2xl ${
        compact ? 'p-5 sm:p-6' : 'p-6 sm:p-8'
      } space-y-5`}
    >
      {/* Header & Mode Switch */}
      {mode !== 'reset' ? (
        <div className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {mode === 'login' ? 'Frivillig-login' : 'Opret frivillig-bruger'}
            </h2>
            <p className="text-sm text-slate-600">
              {mode === 'login'
                ? 'Log ind for automatisk at udfylde dine oplysninger og se dine vagter på tværs af enheder.'
                : 'Opret en gratis bruger på få sekunder med Google eller din e-mail.'}
            </p>
          </div>

          {/* Interactive segmented mode switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2 px-3 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Log ind
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`py-2 px-3 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Opret bruger
            </button>
          </div>

          {/* Google Sign-In / Sign-Up */}
          <button
            type="button"
            disabled={isDisabled}
            onClick={handleGoogleAuth}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {busyGoogle ? <Loader2 className="w-4 h-4 animate-spin text-blue-800" /> : <GoogleMark />}
            <span>{mode === 'login' ? 'Log ind med Google' : 'Opret bruger med Google'}</span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-1 border-t border-slate-200" />
            <span className="px-3 text-xs text-slate-400 font-medium">
              {mode === 'login' ? 'eller log ind med e-mail' : 'eller opret med e-mail'}
            </span>
            <div className="flex-1 border-t border-slate-200" />
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Tilbage til login
          </button>
          <div className="flex items-center gap-2.5 pt-1">
            <div className="p-2 rounded-xl bg-blue-50 text-blue-800 border border-blue-100">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Glemt adgangskode
              </h2>
              <p className="text-xs text-slate-500">
                Vi sender dig et nulstillingslink på e-mail
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Success State */}
      {mode === 'reset' && resetSentTo ? (
        <div className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-1.5 text-sm text-emerald-950">
            <div className="flex items-center gap-2 font-bold text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Nulstillingsmail er sendt!</span>
            </div>
            <p className="text-xs text-emerald-900 leading-relaxed">
              Hvis der findes en bruger med <span className="font-semibold">{resetSentTo}</span>, modtager du inden for få minutter en e-mail med et link til at vælge en ny adgangskode. Husk at tjekke uønsket post/spam.
            </p>
          </div>
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="w-full py-2.5 px-4 bg-blue-900 hover:bg-blue-950 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer"
          >
            Tilbage til login
          </button>
        </div>
      ) : (
        <form onSubmit={handleEmailSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="vol-auth-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Fulde navn *
              </label>
              <input
                id="vol-auth-name"
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Fornavn Efternavn"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="vol-auth-email" className="block text-xs font-semibold text-slate-700 mb-1">
              E-mail *
            </label>
            <input
              id="vol-auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="navn@eksempel.dk"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
            />
          </div>

          {mode !== 'reset' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="vol-auth-password" className="block text-xs font-semibold text-slate-700">
                  Adgangskode *
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => switchMode('reset')}
                    className="text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
                  >
                    Glemt adgangskode?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="vol-auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'register' ? 6 : undefined}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Mindst 6 tegn' : 'Din adgangskode'}
                  className="w-full border border-slate-300 rounded-xl pl-3.5 pr-10 py-2.5 text-sm focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label={showPassword ? 'Skjul adgangskode' : 'Vis adgangskode'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label htmlFor="vol-auth-confirm" className="block text-xs font-semibold text-slate-700 mb-1">
                Gentag adgangskode *
              </label>
              <input
                id="vol-auth-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Gentag adgangskode"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
              />
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 bg-red-50 text-red-700 text-xs font-medium p-3 rounded-xl border border-red-200 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isDisabled}
            className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 ${
              mode === 'register'
                ? 'bg-yellow-400 hover:bg-yellow-500 text-blue-950'
                : 'bg-blue-900 hover:bg-blue-950 text-white'
            }`}
          >
            {busyForm ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : mode === 'reset' ? (
              <Mail className="w-4 h-4" />
            ) : null}
            <span>
              {busyForm
                ? 'Arbejder...'
                : mode === 'login'
                  ? 'Log ind'
                  : mode === 'register'
                    ? 'Opret bruger'
                    : 'Send nulstillingslink'}
            </span>
          </button>
        </form>
      )}
    </div>
  );
}

export function VolunteerAuthView() {
  const { volunteerUser, authReady, displayName, providerLabel, signOutVolunteer } =
    useVolunteerAuth();
  const { isAdmin } = useAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const fromPath = (location.state as { from?: string } | null)?.from || '/mine-vagter';
  const initialModeParam = new URLSearchParams(location.search).get('mode');
  const initialMode: AuthMode =
    initialModeParam === 'register'
      ? 'register'
      : initialModeParam === 'reset'
        ? 'reset'
        : 'login';

  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOutVolunteer();
    } finally {
      setSigningOut(false);
    }
  };

  if (!authReady) {
    return (
      <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-8 mt-8 text-center text-sm text-slate-500">
        Indlæser brugerkonto...
      </div>
    );
  }

  if (volunteerUser) {
    return (
      <div className="max-w-lg mx-auto mt-4 sm:mt-8 space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-full bg-blue-900 text-yellow-400 flex items-center justify-center font-extrabold text-base shrink-0">
              {(displayName || 'F').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Logget ind
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 truncate mt-0.5">
                {displayName || 'Frivillig'}
              </h1>
              <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="truncate">{volunteerUser.email}</span>
                <span aria-hidden="true">·</span>
                <span>{providerLabel}</span>
              </div>
            </div>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">
            Dit navn og din e-mail bliver automatisk udfyldt, når du tilmelder dig vagter, og alle dine tilmeldte vagter samles under <strong>Mine vagter</strong>.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Link
              to="/mine-vagter"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-sm rounded-xl transition-colors whitespace-nowrap"
            >
              Se mine vagter <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-900 hover:bg-blue-950 text-white font-semibold text-sm rounded-xl transition-colors whitespace-nowrap"
            >
              Gå til vagtplaner
            </Link>
          </div>

          {isAdmin && (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>Din konto har også administratoradgang.</span>
              <Link to="/admin" className="font-bold text-blue-800 hover:underline whitespace-nowrap">
                Åbn Admin →
              </Link>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              disabled={signingOut}
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              {signingOut ? 'Logger ud...' : 'Log ud'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto mt-4 sm:mt-8 space-y-4">
      <VolunteerAuthCard
        initialMode={initialMode}
        onSuccess={() => navigate(fromPath, { replace: true })}
      />
      <p className="text-center text-xs text-slate-500">
        <User className="w-3.5 h-3.5 inline mr-1 -mt-0.5 text-slate-400" />
        Frivillig-konti giver ikke adgang til administratorpanelet.
      </p>
    </div>
  );
}
