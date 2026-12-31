import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Loader2, LogIn, Mail, UserPlus } from 'lucide-react';
import {
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
  translateAuthError,
} from '../state/cloud';
import { isNative } from '../state/storage';
import { SitosBrandIcon } from './NavIcons';

type Mode = 'login' | 'signup';

function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function AuthForm({
  compact = false,
  onSuccess,
}: {
  compact?: boolean;
  onSuccess?: () => void;
}) {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.trim() || !password) {
      setError('Renseigne ton adresse e-mail et ton mot de passe.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
      } else {
        await signUpWithEmail(email, password);
      }
      onSuccess?.();
    } catch (err) {
      setError(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      onSuccess?.();
    } catch (err) {
      setError(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setError(null);
    setInfo(null);
    if (!email.trim()) {
      setError('Saisis d’abord ton adresse e-mail pour recevoir le lien.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setInfo('E-mail de réinitialisation envoyé. Vérifie ta boîte de réception.');
    } catch (err) {
      setError(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      <div className="mac-well grid grid-cols-2 p-1 rounded-2xl gap-1">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
            setInfo(null);
          }}
          className={`py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            mode === 'login' ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#646C7D]'
          }`}
        >
          Se connecter
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setError(null);
            setInfo(null);
          }}
          className={`py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            mode === 'signup' ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#646C7D]'
          }`}
        >
          Créer un compte
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-[#586070]">Adresse e-mail</span>
          <input
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="prenom@exemple.fr"
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-black/[0.09] text-sm text-[#12151D] placeholder:text-[#98A0AE] outline-none focus:border-[#FF5C28] focus:ring-2 focus:ring-[#FF5C28]/15 transition-all"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-[#586070]">Mot de passe</span>
          <input
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'signup' ? '6 caractères minimum' : '••••••••'}
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-black/[0.09] text-sm text-[#12151D] placeholder:text-[#98A0AE] outline-none focus:border-[#FF5C28] focus:ring-2 focus:ring-[#FF5C28]/15 transition-all"
          />
        </label>

        {mode === 'login' && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleReset()}
              className="text-xs font-semibold text-[#767F90] hover:text-[#12151D] transition-colors cursor-pointer disabled:opacity-50"
            >
              Mot de passe oublié ?
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-[#FDECEF] border border-[#F25444]/25 text-xs font-semibold text-[#C82E4D] flex items-start gap-2"
          >
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div
            role="status"
            className="px-3.5 py-2.5 rounded-xl bg-[#E8F8F0] border border-[#22B573]/25 text-xs font-semibold text-[#157F4E] flex items-start gap-2"
          >
            <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
            <span>{info}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="btn-primary w-full py-3 sm:py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 tactile-btn cursor-pointer"
        >
          {busy ? (
            <Loader2 size={16} className="animate-spin" />
          ) : mode === 'login' ? (
            <LogIn size={16} />
          ) : (
            <UserPlus size={16} />
          )}
          {mode === 'login' ? 'Se connecter' : 'Créer mon compte'}
        </button>
      </form>

      {!isNative && (
        <>
          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-black/[0.08]" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8E96A6]">ou</span>
            <div className="h-px flex-1 bg-black/[0.08]" />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogle()}
            className="btn-secondary w-full py-3 sm:py-2.5 rounded-xl text-sm font-bold text-[#12151D] flex items-center justify-center gap-2.5 disabled:opacity-60 tactile-btn cursor-pointer"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            Continuer avec Google
          </button>

          {isStandalonePWA() && (
            <p className="text-[11px] text-[#767F90] text-center leading-relaxed flex items-center justify-center gap-1.5">
              <Mail size={12} className="shrink-0" />
              Sur iPhone en app installée, l’e-mail et le mot de passe restent les plus fiables si la fenêtre Google est bloquée.
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function AuthScreen() {
  return (
    <div className="min-h-[100dvh] w-screen bg-[#F5F6F9] flex flex-col items-center justify-center px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-[420px] space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="rounded-[18px] shadow-[0_10px_28px_-8px_rgba(255,90,38,0.45)]">
            <SitosBrandIcon size={58} />
          </div>
          <div>
            <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-[#12151D]">
              Sitos
            </h1>
            <p className="text-sm text-[#6D7586] mt-0.5">
              Planning, frigo, courses et bilan synchronisés partout.
            </p>
          </div>
        </div>

        <div className="tactile-card p-6 sm:p-7">
          <AuthForm />
        </div>

        <p className="text-[11.5px] text-[#8E96A6] text-center">
          Tes données sont strictement privées et accessibles uniquement avec ton compte.
        </p>
      </div>
    </div>
  );
}
