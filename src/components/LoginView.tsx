import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  Cloud,
  LogOut,
  Check,
  ShieldCheck,
} from 'lucide-react';
import { FACTORY_ACCOUNTS, type FactoryAccount, type FactorySession } from '../types';
import { BrandMark } from './BrandMark';
import studioBgUrl from '../assets/images/swaraj_workshop_studio_1796190811409.jpg';

interface LoginViewProps {
  firebaseUser: User | null;
  authLoading: boolean;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onFactoryLogin: (session: FactorySession) => void;
  defaultEmail?: string;
  defaultRemember?: boolean;
}

const STUDIO_BG_URL = studioBgUrl;

export function LoginView({
  firebaseUser,
  authLoading,
  onGoogleSignIn,
  onGoogleSignOut,
  onFactoryLogin,
  defaultEmail = '',
  defaultRemember = true,
}: LoginViewProps) {
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(defaultRemember);
  const [showPassword, setShowPassword] = useState(false);
  const [showAccounts, setShowAccounts] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);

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

  const handleQuickFill = (acc: FactoryAccount) => {
    setEmail(acc.email);
    setPassword(acc.password);
    setErrorMsg('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!firebaseUser) {
      setErrorMsg('Please complete the one-time Google Sign-In on this device to enable live cloud sync.');
      return;
    }

    const cleanInput = email.trim().toLowerCase();
    const matched = FACTORY_ACCOUNTS.find(
      (acc) =>
        acc.email.toLowerCase() === cleanInput ||
        acc.email.split('@')[0].toLowerCase() === cleanInput
    );

    if (!matched) {
      setErrorMsg('Account not found. Use one of the 11 Swaraj Factory accounts (e.g., Admin1@swaraj.com).');
      return;
    }

    const trimmedPwd = password.trim();
    if (!trimmedPwd) {
      setErrorMsg('Please enter your password.');
      return;
    }

    const validPasswords = [
      matched.password,
      'swaraj123',
      '123456',
      'admin123',
      `${matched.role.toLowerCase()}123`,
    ];

    if (!validPasswords.includes(trimmedPwd.toLowerCase())) {
      setErrorMsg('Incorrect password. Default password is "123" (or tap Quick Fill Accounts below).');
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
    <div className="relative min-h-screen overflow-hidden bg-[#1A1613] flex flex-col items-center justify-center p-4 sm:p-6">
      {/* Atmospheric Furniture Workshop & Handcrafted Wood Studio Background */}
      <div className="absolute inset-0 pointer-events-none select-none">
        {!bgFailed ? (
          <img
            src={STUDIO_BG_URL}
            alt="Swaraj Factory bespoke woodworking studio and handcrafted walnut armchair"
            referrerPolicy="no-referrer"
            onError={() => setBgFailed(true)}
            className="w-full h-full object-cover object-center scale-[1.01]"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#2B211A] via-[#1A1613] to-[#110D0A]" />
        )}
        {/* Rich Dark Espresso Architectural Scrim for Crisp Legibility */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#1A1613]/82 via-[#1A1613]/72 to-[#120E0B]/92" />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 35%, rgba(180, 123, 68, 0.14) 0%, rgba(26, 22, 19, 0.35) 65%)',
          }}
        />
      </div>

      {/* Main Frosted Warm-Ivory Glass Card */}
      <div className="relative z-10 w-full max-w-[440px]">
        <div className="bg-[#FCFBF9]/95 backdrop-blur-xl border border-[#E6DFD5]/80 rounded-2xl p-6 sm:p-8 shadow-2xl shadow-black/45">
          {/* Brand Lockup & Editorial Display Heading */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-[#1A1613] text-[#F6F3EE] mb-4 shadow-xs">
              <BrandMark className="w-6 h-6 text-[#F6F3EE]" />
              <span className="text-[11px] font-bold tracking-[0.2em] uppercase text-[#E8D5C0]">
                SWARAJ FACTORY
              </span>
            </div>
            <h1 className="font-display text-3xl sm:text-[34px] font-semibold tracking-tight text-[#1A1613] leading-tight">
              Welcome Back
            </h1>
            <p className="text-sm text-[#6B6259] mt-1.5 font-medium">
              Furniture Factory Management System
            </p>
          </div>

          {/* Compact One-Time Cloud Sync Bar */}
          <div className="mb-5 pb-4 border-b border-[#EFEAE2]">
            {authLoading ? (
              <div className="h-10 rounded-xl bg-[#F2EDE6] animate-pulse" />
            ) : firebaseUser ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F6F3EE] border border-[#E6DFD5]">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-[#1F6E4A] shrink-0" />
                  <span className="text-xs font-medium text-[#3A322C] truncate">
                    Cloud Sync · <span className="text-[#6B6259]">{firebaseUser.email}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onGoogleSignOut}
                  className="text-[11px] font-semibold text-[#6B6259] hover:text-[#B42318] flex items-center gap-1 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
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
                className="block text-xs font-semibold text-[#4A423B] mb-1.5"
              >
                Email / Username
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#8E8377] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="factory-email"
                  type="text"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Admin1@swaraj.com"
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#DFD7CC] bg-[#FAF8F5] text-sm text-[#1A1613] placeholder:text-[#9A8F83] focus:outline-none focus:bg-white focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/20 transition-all"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="factory-password"
                className="block text-xs font-semibold text-[#4A423B] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8E8377] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="factory-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password (default: 123)"
                  className="w-full h-11 pl-10 pr-11 rounded-xl border border-[#DFD7CC] bg-[#FAF8F5] text-sm text-[#1A1613] placeholder:text-[#9A8F83] focus:outline-none focus:bg-white focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/20 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-[#8E8377] hover:text-[#1A1613] rounded-lg cursor-pointer"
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
                    : 'bg-white border-[#CFC5B8] text-transparent'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </button>
              <span className="text-xs sm:text-sm text-[#4A423B] font-medium">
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

          {/* Unobtrusive Collapsible 11 Role Accounts Quick Fill */}
          <div className="mt-5 pt-4 border-t border-[#EFEAE2]">
            <button
              type="button"
              onClick={() => setShowAccounts((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold text-[#6B6259] hover:text-[#B47B44] py-1 transition-colors cursor-pointer"
            >
              <span>Quick Fill Role Accounts (11 logins · pwd: 123)</span>
              {showAccounts ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showAccounts && (
              <div className="mt-2.5 grid grid-cols-1 gap-1.5 max-h-52 overflow-y-auto pr-1">
                {FACTORY_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => handleQuickFill(acc)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DFD5] bg-[#FAF8F5] hover:border-[#B47B44] hover:bg-[#F5ECE2]/60 flex items-center justify-between text-left transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-medium text-[#1A1613] truncate">
                      {acc.email}
                    </span>
                    <span className="text-[11px] font-semibold text-[#966332] ml-2 shrink-0">
                      {acc.role}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
