import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  TrainFront,
  ShieldCheck,
  Clock,
  MailCheck,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Zap,
  MapPin,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function AuthPage() {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot' | 'reset'
  const [loginMethod, setLoginMethod] = useState('otp'); // 'otp' | 'password'
  const [otpSent, setOtpSent] = useState(false);
  const [loginOtp, setLoginOtp] = useState('');
  const [devLoginOtp, setDevLoginOtp] = useState(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [resetStep, setResetStep] = useState('request'); // 'request' | 'verify'
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devResetOtp, setDevResetOtp] = useState(null);
  const [infoMsg, setInfoMsg] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const { login, requestLoginOtp, loginWithOtp, register } = useAuth();
  const navigate = useNavigate();

  const handleResendLoginOtp = async () => {
    setError('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      const data = await requestLoginOtp(email);
      setDevLoginOtp(data.devPreviewOtp || null);
      setInfoMsg(data.message);
      setOtpSent(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to resend OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        if (loginMethod === 'otp') {
          if (!otpSent) {
            const data = await requestLoginOtp(email);
            setDevLoginOtp(data.devPreviewOtp || null);
            setInfoMsg(data.message);
            setOtpSent(true);
          } else {
            await loginWithOtp(email, loginOtp);
            navigate('/', { replace: true });
          }
        } else {
          await login(email, password);
          navigate('/', { replace: true });
        }
      } else if (mode === 'register') {
        await register({ name, email, password, phone });
        navigate('/', { replace: true });
      } else if (mode === 'forgot') {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Unable to send OTP.');
        setDevResetOtp(data.devPreviewOtp || null);
        setInfoMsg(data.message);
        setResetStep('verify');
      } else if (mode === 'reset') {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, otp: resetOtp, newPassword }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Failed to reset password.');
        setInfoMsg(data.message);
        setMode('login');
        setResetStep('request');
        setResetOtp('');
        setNewPassword('');
        setDevResetOtp(null);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to authenticate. Please ensure the server is running.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#06181a] text-white flex items-center justify-center p-4 sm:p-8 lg:p-10">
      {/* Fresh Aurora / Midnight-Teal Ambient Background (Distinct modern travel aesthetic) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 15% 20%, rgba(16, 185, 129, 0.30) 0%, transparent 45%), radial-gradient(circle at 85% 15%, rgba(6, 182, 212, 0.25) 0%, transparent 42%), radial-gradient(circle at 75% 85%, rgba(251, 146, 60, 0.22) 0%, transparent 40%), linear-gradient(145deg, #041315 0%, #092527 48%, #071e22 100%)',
          }}
        />
        {/* Subtle dot matrix texture */}
        <div
          className="absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage: 'radial-gradient(rgba(167, 243, 208, 0.45) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
        {/* Soft glowing orbs */}
        <div className="absolute -top-20 left-1/4 h-96 w-96 rounded-full bg-emerald-400/20 blur-[110px]" />
        <div className="absolute bottom-[-80px] right-[12%] h-[420px] w-[420px] rounded-full bg-cyan-400/15 blur-[120px]" />
        <div className="absolute top-1/2 -left-24 h-80 w-80 rounded-full bg-amber-400/15 blur-[100px]" />

        {/* Stylized flowing route arcs SVG */}
        <svg
          className="absolute inset-0 h-full w-full opacity-25"
          viewBox="0 0 1440 900"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
        >
          <path
            d="M -60 720 C 260 480, 520 680, 860 360 C 1100 130, 1290 220, 1500 80"
            stroke="url(#routeGrad1)"
            strokeWidth="2"
            strokeDasharray="8 10"
          />
          <path
            d="M -40 240 C 310 420, 640 120, 990 460 C 1190 650, 1340 520, 1500 620"
            stroke="url(#routeGrad2)"
            strokeWidth="1.5"
            strokeDasharray="5 12"
          />
          <circle cx="342" cy="596" r="5" fill="#34d399" />
          <circle cx="860" cy="360" r="6" fill="#22d3ee" />
          <circle cx="990" cy="460" r="5" fill="#fbbf24" />
          <defs>
            <linearGradient id="routeGrad1" x1="0" y1="720" x2="1500" y2="80" gradientUnits="userSpaceOnUse">
              <stop stopColor="#10b981" stopOpacity="0.1" />
              <stop offset="0.5" stopColor="#2dd4bf" stopOpacity="0.9" />
              <stop offset="1" stopColor="#fbbf24" stopOpacity="0.3" />
            </linearGradient>
            <linearGradient id="routeGrad2" x1="0" y1="240" x2="1500" y2="620" gradientUnits="userSpaceOnUse">
              <stop stopColor="#22d3ee" stopOpacity="0.2" />
              <stop offset="0.5" stopColor="#6ee7b7" stopOpacity="0.7" />
              <stop offset="1" stopColor="#f97316" stopOpacity="0.2" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* Centered Modern Glass Container */}
      <div className="relative z-10 w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Brand Showcase */}
        <div className="lg:col-span-7 space-y-7">
          {/* Logo */}
          <div className="inline-flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-400 to-cyan-500 text-[#052422] shadow-lg shadow-emerald-500/25">
              <TrainFront className="h-6 w-6" />
            </div>
            <div>
              <div className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2">
                Online Smart Booking
              </div>
              <div className="text-xs font-medium text-emerald-200/80 tracking-wide">
                Intelligent Real-Time Rail Reservations
              </div>
            </div>
          </div>

          {/* Headline */}
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-emerald-400/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 backdrop-blur-md mb-5">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Smart Lock Technology • Auto-Release on Exit
            </div>

            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] text-white">
              Travel smarter with{' '}
              <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-amber-200 bg-clip-text text-transparent">
                instant seat protection.
              </span>
            </h1>

            <p className="mt-5 text-base sm:text-lg text-teal-100/80 leading-relaxed">
              Your chosen berth is held exclusively for <strong className="text-white">10 minutes</strong> during payment &amp; email OTP — and released instantly the moment you step back or exit.
            </p>
          </div>

          {/* Floating Glass Smart Boarding Pass Preview */}
          <div className="hidden sm:block max-w-lg rounded-3xl border border-white/15 bg-white/[0.07] p-5 backdrop-blur-xl shadow-2xl">
            <div className="flex items-center justify-between text-xs text-teal-200/90 mb-3">
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-live-dot" />
                LIVE EXPRESS #12951
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-300/25 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-200">
                <Clock className="h-3 w-3" /> Hold 10:00
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="font-mono text-2xl font-extrabold text-white">MMCT</div>
                <div className="text-xs text-teal-200/75">Mumbai Central • 17:00</div>
              </div>
              <div className="flex-1 flex flex-col items-center">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-emerald-200/80 mb-1">
                  15h 32m
                </div>
                <div className="w-full flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <div className="h-[2px] flex-1 border-t-2 border-dashed border-teal-300/50" />
                  <MapPin className="h-4 w-4 text-amber-300" />
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-2xl font-extrabold text-white">NDLS</div>
                <div className="text-xs text-teal-200/75">New Delhi • 08:32</div>
              </div>
            </div>
          </div>

          {/* 3 Compact Feature Pills */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-xl">
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3 backdrop-blur-sm">
              <Zap className="h-4 w-4 text-amber-300 shrink-0" />
              <div className="text-xs font-semibold text-teal-50">Instant release on exit</div>
            </div>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3 backdrop-blur-sm">
              <MailCheck className="h-4 w-4 text-emerald-300 shrink-0" />
              <div className="text-xs font-semibold text-teal-50">Email OTP checkout</div>
            </div>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3 backdrop-blur-sm">
              <ShieldCheck className="h-4 w-4 text-cyan-300 shrink-0" />
              <div className="text-xs font-semibold text-teal-50">15 live IRCTC routes</div>
            </div>
          </div>
        </div>

        {/* Right Auth Form Card */}
        <div className="lg:col-span-5">
          <div className="rounded-3xl border border-white/20 bg-white/95 backdrop-blur-xl text-slate-900 shadow-2xl shadow-black/30 p-7 sm:p-9 animate-fade-up">
            {/* Tabs */}
            <div className="grid grid-cols-2 rounded-2xl bg-slate-100 p-1.5 mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfoMsg('');
                }}
                className={`rounded-xl py-2.5 text-sm font-bold transition ${
                  mode === 'login'
                    ? 'bg-gradient-to-r from-emerald-700 to-teal-700 text-white shadow'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setInfoMsg('');
                }}
                className={`rounded-xl py-2.5 text-sm font-bold transition ${
                  mode === 'register'
                    ? 'bg-gradient-to-r from-emerald-700 to-teal-700 text-white shadow'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>

            {mode === 'login' && (
              <div className="grid grid-cols-2 gap-2 mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMethod('otp');
                    setError('');
                    setInfoMsg('');
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition ${
                    loginMethod === 'otp'
                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                      : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <MailCheck className="h-3.5 w-3.5" /> Email OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMethod('password');
                    setError('');
                    setInfoMsg('');
                  }}
                  className={`rounded-xl border py-2 text-xs font-bold transition ${
                    loginMethod === 'password'
                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                      : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Password
                </button>
              </div>
            )}

            <h2 className="text-2xl font-extrabold text-slate-900">
              {mode === 'login' ? 'Welcome back' : 'Create your account'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {mode === 'login'
                ? loginMethod === 'otp'
                  ? 'We’ll email a 6-digit one-time password straight to your inbox.'
                  : 'Sign in with your email and password.'
                : 'Use your email address to receive instant booking & login OTPs.'}
            </p>

            {error && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {error}
              </div>
            )}

            {infoMsg && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                {infoMsg}
                {(devResetOtp || devLoginOtp) && (
                  <div className="mt-1 font-mono text-sm">
                    Dev OTP: <strong>{devLoginOtp || devResetOtp}</strong>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Rushikesh Honmane"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Email Address (for OTP)
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
                />
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Mobile Number <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
                  />
                </div>
              )}

              {mode === 'login' && loginMethod === 'otp' && otpSent && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Enter 6-Digit Email OTP
                    </label>
                    <button
                      type="button"
                      onClick={handleResendLoginOtp}
                      disabled={submitting}
                      className="text-xs font-semibold text-teal-700 hover:underline disabled:opacity-50"
                    >
                      Resend OTP
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    autoFocus
                    maxLength={6}
                    value={loginOtp}
                    onChange={(e) => setLoginOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full rounded-xl border-2 border-teal-200 bg-teal-50/40 px-4 py-3 text-center font-mono text-2xl font-extrabold tracking-[0.45em] text-slate-900 outline-none focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-500/20"
                  />
                </div>
              )}

              {(mode === 'register' || (mode === 'login' && loginMethod === 'password')) && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Password
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setResetStep('request');
                          setError('');
                          setInfoMsg('');
                        }}
                        className="text-xs font-semibold text-teal-700 hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPwd ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter your password'}
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 pr-11 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {(mode === 'forgot' && resetStep === 'verify') || mode === 'reset' ? (
                <>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      6-Digit Reset OTP
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={resetOtp}
                      onChange={(e) => {
                        setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                        setMode('reset');
                      }}
                      placeholder="Enter OTP from email"
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-mono text-lg tracking-widest text-slate-900 outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      New Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        setMode('reset');
                      }}
                      placeholder="Minimum 6 characters"
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-teal-600"
                    />
                  </div>
                </>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-700/25 hover:from-emerald-700 hover:via-teal-700 hover:to-cyan-700 transition disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    {mode === 'login'
                      ? loginMethod === 'otp'
                        ? otpSent
                          ? 'Verify OTP & Sign In'
                          : 'Send Login OTP to Email'
                        : 'Sign In to Smart Booking'
                      : mode === 'register'
                        ? 'Create Account & Continue'
                        : mode === 'reset'
                          ? 'Update Password'
                          : 'Send Reset OTP to Email'}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              {(mode === 'forgot' || mode === 'reset') && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setInfoMsg('');
                  }}
                  className="w-full text-center text-xs font-bold text-slate-500 hover:text-teal-700"
                >
                  ← Back to Sign In
                </button>
              )}
            </form>

            <div className="mt-5 rounded-xl bg-teal-50 border border-teal-100 p-3 text-[11px] text-teal-900 leading-relaxed">
              <strong>Live demo tip:</strong> Open a second incognito window with another email to see real-time seat locking and instant auto-release when you exit.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
