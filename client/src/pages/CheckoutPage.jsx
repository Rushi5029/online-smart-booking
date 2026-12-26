import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  MailCheck,
  CreditCard,
  Smartphone,
  Building2,
  Wallet,
  ShieldCheck,
  Loader2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import api, { releaseSeatsBeacon } from '../api/client';
import { useAuth } from '../context/AuthContext';
import LockTimer from '../components/LockTimer';
import TicketReceipt from '../components/TicketReceipt';

const PAYMENT_METHODS = [
  { id: 'UPI', label: 'UPI / GPay / PhonePe', icon: Smartphone, placeholder: 'yourname@upi' },
  { id: 'Card', label: 'Credit / Debit Card', icon: CreditCard, placeholder: '4111 •••• •••• 1111 (Demo)' },
  { id: 'NetBanking', label: 'Net Banking', icon: Building2, placeholder: 'State Bank of India (Demo)' },
  { id: 'Wallet', label: 'Smart Wallet', icon: Wallet, placeholder: 'OSB Pay Balance (Demo)' },
];

export default function CheckoutPage() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [step, setStep] = useState('details'); // 'details' | 'otp' | 'confirmed' | 'expired'
  const [passengers, setPassengers] = useState(() =>
    (state?.lockedSeats || []).map((seat, idx) => ({
      seatNumber: seat.seatNumber,
      seatLabel: seat.seatLabel,
      berthType: seat.berthType,
      name: idx === 0 ? user?.name || '' : '',
      age: '',
      gender: 'Male',
      berthPreference: 'No Preference',
    }))
  );
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentDetail, setPaymentDetail] = useState('');

  const [bookingId, setBookingId] = useState(null);
  const [pnr, setPnr] = useState('');
  const [otp, setOtp] = useState('');
  const [devPreviewOtp, setDevPreviewOtp] = useState(null);
  const [deliveredVia, setDeliveredVia] = useState('smtp');
  const [lockExpiresAt, setLockExpiresAt] = useState(state?.lockExpiresAt || null);
  const [fareSummary, setFareSummary] = useState(null);
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [savedTravellers, setSavedTravellers] = useState([]);

  useEffect(() => {
    api
      .get('/auth/travellers')
      .then((res) => setSavedTravellers(res.data.travellers || []))
      .catch(() => {});
  }, []);

  const handleApplyTraveller = (traveller, idx) => {
    setPassengers((prev) =>
      prev.map((p, i) =>
        i === idx
          ? {
              ...p,
              name: traveller.name,
              age: traveller.age,
              gender: traveller.gender || 'Male',
              berthPreference: traveller.berthPreference || 'No Preference',
            }
          : p
      )
    );
  };

  const handleSaveTraveller = async (p) => {
    if (!p.name || !p.age) return;
    try {
      const { data } = await api.post('/auth/travellers', {
        name: p.name,
        age: Number(p.age),
        gender: p.gender,
        berthPreference: p.berthPreference,
      });
      setSavedTravellers(data.travellers || []);
      setInfoMsg(`Saved ${p.name} for future quick bookings!`);
    } catch {
      // ignore
    }
  };

  // Track completion / manual release so navigating back or closing tab releases locked seats immediately
  const confirmedRef = useRef(false);
  const manuallyReleasedRef = useRef(false);

  const lockedSeatNumbers = (state?.lockedSeats || []).map((s) => s.seatNumber);

  // Immediately release seat(s) if user exits/closes/refreshes tab or navigates away before OTP confirmation
  useEffect(() => {
    if (!state?.train || !lockedSeatNumbers.length) return undefined;

    const releasePayload = {
      trainNumber: state.train.trainNumber,
      journeyDate: state.journeyDate,
      coach: state.coach,
      seatNumbers: lockedSeatNumbers,
    };

    const handlePageHide = () => {
      if (confirmedRef.current || manuallyReleasedRef.current) return;
      releaseSeatsBeacon(releasePayload);
    };

    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);

      // Guard against React 18 StrictMode double-mount: only release if pathname actually left /checkout
      setTimeout(() => {
        if (
          !confirmedRef.current &&
          !manuallyReleasedRef.current &&
          window.location.pathname !== '/checkout'
        ) {
          manuallyReleasedRef.current = true;
          releaseSeatsBeacon(releasePayload);
        }
      }, 60);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!state?.train || !state?.lockedSeats?.length) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h2 className="text-xl font-bold text-rail-900">No active checkout session</h2>
        <p className="mt-2 text-sm text-slate-500">
          Please search a train and lock your seat(s) first.
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-5 rounded-xl bg-rail-900 px-6 py-3 text-sm font-bold text-white"
        >
          Browse Trains
        </button>
      </div>
    );
  }

  const { train, journeyDate, coach, classCode, classLabel, farePerSeat, fromCode, toCode, quota = 'General' } = state;

  const updatePassenger = (idx, field, value) => {
    setPassengers((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));
  };

  const baseFare = farePerSeat * passengers.length;
  const quotaSurcharge =
    quota === 'Tatkal' ? Math.round(Math.min(400, farePerSeat * 0.25)) * passengers.length : 0;
  const gstAmount = classCode === 'SL' ? 0 : Math.round((baseFare + quotaSurcharge) * 0.05);
  const totalFare = baseFare + quotaSurcharge + gstAmount;

  const handleInitiate = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { data } = await api.post('/bookings/initiate', {
        trainNumber: train.trainNumber,
        journeyDate,
        coach,
        fromCode,
        toCode,
        passengers,
        quota,
        paymentMethod,
        paymentDetailsLabel: paymentDetail || paymentMethod,
      });

      setBookingId(data.bookingId);
      setPnr(data.pnr);
      setLockExpiresAt(data.lockExpiresAt);
      setDeliveredVia(data.deliveredVia);
      setDevPreviewOtp(data.devPreviewOtp || null);
      setFareSummary({
        baseFare: data.baseFare,
        gstAmount: data.gstAmount,
        totalFare: data.totalFare,
      });
      setInfoMsg(data.message);
      setStep('otp');
    } catch (err) {
      if (err.response?.status === 410 || err.response?.data?.code === 'LOCK_EXPIRED') {
        setStep('expired');
      }
      setError(err.response?.data?.message || 'Unable to send OTP. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { data } = await api.post('/bookings/verify-otp', {
        bookingId,
        otp: otp.trim(),
      });
      confirmedRef.current = true;
      setConfirmedBooking(data.booking);
      setStep('confirmed');
    } catch (err) {
      if (err.response?.status === 410 || err.response?.data?.code === 'LOCK_EXPIRED') {
        setStep('expired');
      }
      setError(err.response?.data?.message || 'OTP verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    setResending(true);
    setError('');
    try {
      const { data } = await api.post('/bookings/resend-otp', { bookingId });
      setDevPreviewOtp(data.devPreviewOtp || null);
      setInfoMsg(data.message);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to resend OTP.');
    } finally {
      setResending(false);
    }
  };

  if (step === 'confirmed' && confirmedBooking) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10 space-y-6 animate-fade-up">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-full bg-emerald-600 text-white flex items-center justify-center">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-emerald-900">Booking Confirmed!</h2>
              <p className="text-sm text-emerald-800">
                OTP verified. Your seat(s) are now permanently reserved & emailed to <strong>{user?.email}</strong>.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate('/bookings')}
              className="rounded-xl bg-white border border-emerald-300 px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              My Bookings
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="rounded-xl bg-rail-900 px-4 py-2 text-xs font-bold text-white hover:bg-rail-800"
            >
              Book Another
            </button>
          </div>
        </div>

        <TicketReceipt booking={confirmedBooking} />
      </div>
    );
  }

  if (step === 'expired') {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="h-16 w-16 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4">
          <AlertTriangle className="h-8 w-8" />
        </div>
        <h2 className="text-2xl font-extrabold text-rail-900">10-Minute Seat Lock Expired</h2>
        <p className="mt-2 text-sm text-slate-600">
          {error || 'Your payment & OTP window ended before confirmation, so the seat(s) were automatically released for other passengers.'}
        </p>
        <button
          type="button"
          onClick={() => navigate(`/train/${train.trainNumber}/seats?date=${journeyDate}&coach=${coach}&class=${classCode}&from=${fromCode}&to=${toCode}`)}
          className="mt-6 rounded-xl bg-rail-900 px-6 py-3 text-sm font-bold text-white hover:bg-rail-800"
        >
          Back to Seat Selection
        </button>
      </div>
    );
  }

  const handleBackToSeats = async () => {
    if (!confirmedRef.current && !manuallyReleasedRef.current) {
      manuallyReleasedRef.current = true;
      try {
        await api.post('/seats/release', {
          trainNumber: train.trainNumber,
          journeyDate,
          coach,
          seatNumbers: lockedSeatNumbers,
        });
      } catch {
        // ignore release error during navigation
      }
    }
    navigate(
      `/train/${train.trainNumber}/seats?date=${journeyDate}&coach=${coach}&class=${classCode}&from=${fromCode}&to=${toCode}`
    );
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <button
          type="button"
          onClick={handleBackToSeats}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-rail-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Seat Map (Releases Lock)
        </button>
        {lockExpiresAt && (
          <LockTimer
            expiresAt={lockExpiresAt}
            label="Complete payment & OTP within"
            onExpire={() => setStep('expired')}
          />
        )}
      </div>

      {/* Stepper */}
      <div className="flex items-center gap-3 mb-7 text-xs font-bold">
        <span className="rounded-full bg-emerald-100 text-emerald-700 px-3 py-1">1. Seats Locked</span>
        <span className="h-[2px] w-8 bg-slate-300" />
        <span className={`rounded-full px-3 py-1 ${step === 'details' ? 'bg-rail-900 text-white' : 'bg-emerald-100 text-emerald-700'}`}>
          2. Passenger & Payment
        </span>
        <span className="h-[2px] w-8 bg-slate-300" />
        <span className={`rounded-full px-3 py-1 ${step === 'otp' ? 'bg-saffron-500 text-white' : 'bg-slate-200 text-slate-500'}`}>
          3. Email OTP Verify
        </span>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        <div className="lg:col-span-8">
          {step === 'details' ? (
            <form onSubmit={handleInitiate} className="space-y-6">
              {/* Passenger Forms */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
                <h2 className="text-lg font-extrabold text-rail-900 mb-4">Passenger Details</h2>
                <div className="space-y-5">
                  {passengers.map((p, idx) => (
                    <div key={p.seatNumber} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <span className="text-xs font-bold uppercase tracking-wider text-rail-800">
                          Passenger {idx + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveTraveller(p)}
                            className="text-[11px] font-bold text-teal-700 hover:underline"
                          >
                            + Save traveller
                          </button>
                          <span className="font-mono text-xs font-bold bg-saffron-100 text-saffron-800 px-2.5 py-0.5 rounded-full">
                            Seat {p.seatLabel} ({p.berthType})
                          </span>
                        </div>
                      </div>
                      {savedTravellers.length > 0 && (
                        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-semibold text-slate-500">Quick fill:</span>
                          {savedTravellers.map((t) => (
                            <button
                              key={t._id || `${t.name}-${t.age}`}
                              type="button"
                              onClick={() => handleApplyTraveller(t, idx)}
                              className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 font-semibold text-teal-800 hover:bg-teal-600 hover:text-white transition"
                            >
                              {t.name} ({t.age})
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-6">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Full Name</label>
                          <input
                            type="text"
                            required
                            value={p.name}
                            onChange={(e) => updatePassenger(idx, 'name', e.target.value)}
                            placeholder="As on Govt ID"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-rail-700 focus:ring-2 focus:ring-rail-700/15"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Age</label>
                          <input
                            type="number"
                            required
                            min={1}
                            max={120}
                            value={p.age}
                            onChange={(e) => updatePassenger(idx, 'age', e.target.value)}
                            placeholder="24"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-rail-700 focus:ring-2 focus:ring-rail-700/15"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Gender</label>
                          <select
                            value={p.gender}
                            onChange={(e) => updatePassenger(idx, 'gender', e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-rail-700"
                          >
                            <option value="Male">Male</option>
                            <option value="Female">Female</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Payment Method */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-extrabold text-rail-900">Payment Method</h2>
                  <span className="text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200 px-2.5 py-0.5 rounded-full">
                    Simulated Gateway • Real Email OTP
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                  {PAYMENT_METHODS.map((pm) => {
                    const Icon = pm.icon;
                    const active = paymentMethod === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id)}
                        className={`flex items-center gap-3 rounded-xl border-2 p-3.5 text-left transition ${
                          active
                            ? 'border-rail-900 bg-rail-50 text-rail-900'
                            : 'border-slate-200 hover:border-slate-300 text-slate-700'
                        }`}
                      >
                        <Icon className={`h-5 w-5 ${active ? 'text-saffron-600' : 'text-slate-400'}`} />
                        <span className="text-sm font-bold">{pm.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">
                    {PAYMENT_METHODS.find((m) => m.id === paymentMethod)?.label} Reference
                  </label>
                  <input
                    type="text"
                    value={paymentDetail}
                    onChange={(e) => setPaymentDetail(e.target.value)}
                    placeholder={PAYMENT_METHODS.find((m) => m.id === paymentMethod)?.placeholder}
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-rail-700 focus:ring-2 focus:ring-rail-700/15"
                  />
                </div>

                <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2.5">
                  <MailCheck className="h-5 w-5 shrink-0 text-emerald-600" />
                  <span>
                    A 6-digit verification OTP will be sent to your login email:{' '}
                    <strong>{user?.email}</strong>
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-saffron-500 to-saffron-600 px-6 py-4 text-sm font-bold text-white shadow-lg hover:from-saffron-600 hover:to-saffron-700 transition disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <MailCheck className="h-4 w-4" />
                      Pay ₹{totalFare.toLocaleString('en-IN')} & Send OTP to Email
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            /* OTP Verification Card */
            <form
              onSubmit={handleVerifyOtp}
              className="rounded-2xl border border-slate-200 bg-white p-8 shadow-elevated animate-fade-up"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-saffron-100 text-saffron-600 mb-4">
                <MailCheck className="h-7 w-7" />
              </div>
              <h2 className="text-2xl font-extrabold text-rail-900">Enter 6-Digit Email OTP</h2>
              <p className="mt-1.5 text-sm text-slate-600">
                {infoMsg || `We sent a verification code to ${user?.email}.`}
              </p>

              {/* Shown ONLY when SMTP is not configured in local dev */}
              {deliveredVia === 'dev_console' && devPreviewOtp && (
                <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
                  <div className="font-bold uppercase tracking-wider mb-1">
                    Dev Mode Preview (Configure SMTP in server/.env for real Gmail delivery)
                  </div>
                  <div className="text-sm">
                    Test OTP for <strong>{user?.email}</strong>:{' '}
                    <span className="font-mono text-lg font-extrabold tracking-widest bg-white px-2 py-0.5 rounded border border-amber-300">
                      {devPreviewOtp}
                    </span>
                  </div>
                </div>
              )}

              <div className="mt-6">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  One-Time Password (PNR {pnr})
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  autoFocus
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full rounded-2xl border-2 border-rail-200 bg-slate-50 px-5 py-4 text-center font-mono text-3xl font-extrabold tracking-[0.5em] text-rail-900 outline-none focus:border-saffron-500 focus:bg-white focus:ring-4 focus:ring-saffron-500/15"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || otp.length !== 6}
                className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 px-6 py-4 text-sm font-bold text-white shadow-lg hover:from-emerald-700 hover:to-emerald-800 transition disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    Verify OTP & Confirm Seat(s)
                  </>
                )}
              </button>

              <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                <span>Didn’t receive it? Check spam or resend.</span>
                <button
                  type="button"
                  disabled={resending}
                  onClick={handleResendOtp}
                  className="inline-flex items-center gap-1 font-bold text-rail-800 hover:text-saffron-600"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
                  Resend OTP
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Summary Sidebar */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card space-y-4">
            <div>
              <span className="font-mono text-xs font-bold bg-rail-900 text-white px-2 py-0.5 rounded">
                #{train.trainNumber}
              </span>
              <h3 className="mt-2 text-base font-extrabold text-rail-900">{train.name}</h3>
              <p className="text-xs font-semibold text-teal-800 mt-1.5">
                {state.segmentFrom?.name || fromCode || train.source.code} ({fromCode || train.source.code}) →{' '}
                {state.segmentTo?.name || toCode || train.destination.code} ({toCode || train.destination.code})
              </p>
              <p className="text-xs font-mono text-slate-500 mt-1">
                {state.segmentDeparture || train.departureTime} → {state.segmentArrival || train.arrivalTime} •{' '}
                <strong className="text-rail-900">{state.segmentDuration || train.duration}</strong> • PF{' '}
                {state.boardingPlatform || 1}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Journey Date: {journeyDate} • {state.segmentDistanceKm || train.distanceKm} km
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Class / Coach</span>
                <span className="font-bold text-rail-900">
                  {classLabel} ({classCode}) • {coach}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Locked Seats</span>
                <span className="font-mono font-bold text-saffron-700">
                  {passengers.map((p) => p.seatLabel).join(', ')}
                </span>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Base Fare ({passengers.length} × ₹{farePerSeat})</span>
                <span className="font-mono">₹{(fareSummary?.baseFare ?? baseFare).toLocaleString('en-IN')}</span>
              </div>
              {quotaSurcharge > 0 && (
                <div className="flex justify-between text-amber-700 font-semibold">
                  <span>Tatkal Quota Surcharge</span>
                  <span className="font-mono">+₹{(fareSummary?.quotaSurcharge ?? quotaSurcharge).toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>GST {classCode === 'SL' ? '(Exempt)' : '(5%)'}</span>
                <span className="font-mono">₹{(fareSummary?.gstAmount ?? gstAmount).toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-lg font-extrabold text-rail-900 pt-2 border-t border-slate-100">
                <span>Total Payable</span>
                <span className="font-mono text-emerald-700">
                  ₹{(fareSummary?.totalFare ?? totalFare).toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
