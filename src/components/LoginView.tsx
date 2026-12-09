import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Cloud,
  LogOut,
  Check,
  ShieldCheck,
} from 'lucide-react';
import { FACTORY_ACCOUNTS, type FactorySession } from '../types';

interface LoginViewProps {
  firebaseUser: User | null;
  authLoading: boolean;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onFactoryLogin: (session: FactorySession) => void;
  defaultRemember?: boolean;
}

const SWARAJ_LOGIN_POSTER_URL = `${import.meta.env.BASE_URL}assets/aistudio/Gemini_Generated_Image_7jyzlu7jyzlu7jyz_2b28604a.png`;

export function LoginView({
  firebaseUser,
  authLoading,
  onGoogleSignIn,
  onGoogleSignOut,
  onFactoryLogin,
  defaultRemember = true,
}: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(defaultRemember);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);

  const handleGoogleConnect = async () => {
    setErrorMsg('');
    setGoogleBusy(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.';
      if (msg.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setErrorMsg(
          `Domain "${host}" is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!firebaseUser) {
      setErrorMsg('Please complete the one-time Google Sign-In on this device to enable live cloud sync.');
      return;
    }

    const cleanInput = email.trim().toLowerCase();
    if (!cleanInput) {
      setErrorMsg('Please enter your email or username.');
      return;
    }

    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    const matched = FACTORY_ACCOUNTS.find(
      (acc) =>
        acc.email.toLowerCase() === cleanInput ||
        acc.email.split('@')[0].toLowerCase() === cleanInput
    );

    if (!matched || password !== matched.password) {
      setErrorMsg('Invalid email/username or password.');
      return;
    }

    onFactoryLogin({
      email: matched.email,
      role: matched.role,
      label: matched.label,
      rememberMe,
    });
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#1A1613] flex flex-col items-center justify-center px-4 pt-16 pb-8 sm:px-6 sm:pt-24 sm:pb-10">
      {/* Full-Bleed Swaraj Furniture Background Poster Shifted Slightly Upward */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none select-none overflow-hidden"
      >
        <img
          src={SWARAJ_LOGIN_POSTER_URL}
          alt=""
          className="w-full h-full object-cover object-[50%_22%] scale-[1.05] -translate-y-4 sm:-translate-y-6"
        />
        <div className="absolute inset-0 bg-[#1A1613]/22" />
      </div>

      {/* Centered Translucent Frosted Glass Login Box */}
      <div className="relative z-10 w-full max-w-[420px] mt-10 sm:mt-16">
        <div className="bg-white/38 backdrop-blur-md border border-white/40 rounded-2xl p-5 sm:p-7 shadow-[0_24px_60px_-20px_rgba(15,10,6,0.55)]">
          <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-[#120E0B] text-center mb-4 leading-tight drop-shadow-[0_1px_1px_rgba(255,255,255,0.45)]">
            Welcome Back
          </h1>

          {/* Compact One-Time Cloud Sync Bar */}
          <div className="mb-4 pb-4 border-b border-white/35">
            {authLoading ? (
              <div className="h-10 rounded-xl bg-white/70 animate-pulse" />
            ) : firebaseUser ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/82 border border-[#D8CFC3]">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-[#1F6E4A] shrink-0" />
                  <span className="text-xs font-semibold text-[#1A1613] truncate">
                    Cloud Sync · <span className="text-[#4A423B] font-medium">{firebaseUser.email}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onGoogleSignOut}
                  className="text-[11px] font-bold text-[#4A423B] hover:text-[#B42318] flex items-center gap-1 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <LogOut className="w-3 h-3" />
                  Switch
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={googleBusy}
                onClick={handleGoogleConnect}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#1A1613] hover:bg-[#2C2520] text-[#F6F3EE] font-semibold text-xs sm:text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Cloud className="w-4 h-4 text-[#D4A373]" />
                {googleBusy ? 'Connecting Google...' : 'One-Time Google Sign-In for Cloud Sync'}
              </button>
            )}
          </div>

          {/* Factory Role-Based Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="factory-email"
                className="block text-xs font-bold text-[#1A1613] mb-1.5"
              >
                Email / Username
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#6B6259] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="factory-email"
                  type="text"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter email or username"
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#D4CBBF] bg-white/88 text-sm font-medium text-[#1A1613] placeholder:text-[#7A7066] focus:outline-none focus:bg-white focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/25 transition-all"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="factory-password"
                className="block text-xs font-bold text-[#1A1613] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6B6259] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="factory-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full h-11 pl-10 pr-11 rounded-xl border border-[#D4CBBF] bg-white/88 text-sm font-medium text-[#1A1613] placeholder:text-[#7A7066] focus:outline-none focus:bg-white focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/25 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-[#6B6259] hover:text-[#1A1613] rounded-lg cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Remember Me */}
            <label className="flex items-center gap-2.5 cursor-pointer select-none py-0.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={rememberMe}
                onClick={() => setRememberMe((v) => !v)}
                className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                  rememberMe
                    ? 'bg-[#B47B44] border-[#B47B44] text-white'
                    : 'bg-white/90 border-[#BFB5A8] text-transparent'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </button>
              <span className="text-xs sm:text-sm text-[#1A1613] font-semibold">
                Remember Me / Keep Me Logged In
              </span>
            </label>

            {errorMsg && (
              <div className="rounded-xl bg-[#FDF0EE] border border-[#F3CBC6] px-3.5 py-2.5 text-xs font-medium text-[#B42318]">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#B47B44] to-[#9B6633] hover:from-[#9F6A37] hover:to-[#875628] active:scale-[0.99] text-white font-bold text-sm tracking-[0.08em] shadow-md shadow-[#B47B44]/25 transition-all cursor-pointer"
            >
              LOGIN
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
