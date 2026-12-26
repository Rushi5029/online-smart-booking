import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  RefreshCw,
  Lock,
  AlertTriangle,
  Unlock,
  ArrowRight,
  Loader2,
  ShieldCheck,
  Users,
  Bell,
  BellRing,
  Zap,
  X,
} from 'lucide-react';
import api, { releaseSeatsBeacon } from '../api/client';
import { useAuth } from '../context/AuthContext';
import SeatMap from '../components/SeatMap';
import LockTimer, { formatMmSs } from '../components/LockTimer';

// Lightweight pleasant chime using Web Audio API (no external audio file needed)
const playAlertChime = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.34);
    });
  } catch {
    // ignore if browser blocks autoplay audio
  }
};

export default function SeatBookingPage() {
  const { trainNumber } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { socket, user } = useAuth();

  const journeyDate = searchParams.get('date') || new Date().toISOString().slice(0, 10);
  const fromParam = searchParams.get('from') || '';
  const toParam = searchParams.get('to') || '';
  const classParam = searchParams.get('class') || '';
  const coachParam = searchParams.get('coach') || '';
  const quotaParam = searchParams.get('quota') || 'General';

  const [train, setTrain] = useState(null);
  const [activeCoach, setActiveCoach] = useState(coachParam);
  const [seatsData, setSeatsData] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [watchedSeats, setWatchedSeats] = useState([]);
  const [demoShortLock, setDemoShortLock] = useState(false);
  const [loading, setLoading] = useState(true);
  const [locking, setLocking] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [alert, setAlert] = useState(null); // { type, text, seatNumber?, seatLabel? }
  const [toasts, setToasts] = useState([]);
  const [tick, setTick] = useState(0);

  const navigatingToCheckoutRef = useRef(false);
  const myLockedNumsRef = useRef([]);
  const watchedSeatsRef = useRef([]);

  useEffect(() => {
    watchedSeatsRef.current = watchedSeats;
  }, [watchedSeats]);

  const pushToast = useCallback((type, text) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [{ id, type, text }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const loadTrain = async () => {
      try {
        const { data } = await api.get(`/trains/${trainNumber}`, {
          params: {
            date: journeyDate,
            ...(fromParam ? { from: fromParam } : {}),
            ...(toParam ? { to: toParam } : {}),
          },
        });
        setTrain(data.train);
        const targetClass =
          data.train.classes.find((c) => c.code === classParam) || data.train.classes[0];
        if (!coachParam || !data.train.classes.some((c) => c.coaches.includes(coachParam))) {
          setActiveCoach(targetClass.coaches[0]);
        }
      } catch (err) {
        setAlert({ type: 'error', text: err.response?.data?.message || 'Failed to load train details.' });
      }
    };
    loadTrain();
  }, [trainNumber, journeyDate, classParam, coachParam, fromParam, toParam]);

  const fetchSeats = useCallback(
    async (silent = false) => {
      if (!activeCoach) return;
      if (!silent) setLoading(true);
      try {
        const { data } = await api.get(`/seats/${trainNumber}/${journeyDate}/${activeCoach}`, {
          params: {
            ...(fromParam ? { from: fromParam } : {}),
            ...(toParam ? { to: toParam } : {}),
          },
        });
        setSeatsData(data);

        const myLockedNums = data.seats.filter((s) => s.lockedByMe).map((s) => s.seatNumber);
        myLockedNumsRef.current = myLockedNums;
        if (myLockedNums.length > 0) {
          setSelectedSeats((prev) => [
            ...new Set([
              ...prev.filter((n) =>
                data.seats.some((s) => s.seatNumber === n && (s.status === 'available' || s.lockedByMe))
              ),
              ...myLockedNums,
            ]),
          ]);
        } else {
          setSelectedSeats((prev) =>
            prev.filter((n) => data.seats.some((s) => s.seatNumber === n && s.status === 'available'))
          );
        }

        // Check if any watched seat became available during fetch
        if (watchedSeatsRef.current.length > 0) {
          const freed = data.seats.filter(
            (s) => watchedSeatsRef.current.includes(s.seatNumber) && s.status === 'available'
          );
          if (freed.length > 0) {
            playAlertChime();
            freed.forEach((s) => {
              pushToast('notify', `Good news! Seat ${s.seatLabel} is now AVAILABLE — click to lock it!`);
            });
            setWatchedSeats((prev) => prev.filter((n) => !freed.some((f) => f.seatNumber === n)));
          }
        }
      } catch (err) {
        setAlert({ type: 'error', text: err.response?.data?.message || 'Could not load coach seats.' });
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [trainNumber, journeyDate, activeCoach, fromParam, toParam, pushToast]
  );

  useEffect(() => {
    fetchSeats();
  }, [fetchSeats]);

  // Real-time Socket.IO subscription with live toast alerts & Notify-Me chime
  useEffect(() => {
    if (!socket || !activeCoach) return undefined;

    const payload = { trainNumber, journeyDate, coach: activeCoach };
    socket.emit('coach:join', payload);

    const handleUpdate = (msg) => {
      if (
        msg.trainNumber !== trainNumber ||
        msg.journeyDate !== journeyDate ||
        msg.coach !== activeCoach
      ) {
        return;
      }

      const labels = msg.seatLabels?.length
        ? msg.seatLabels.join(', ')
        : (msg.seatNumbers || []).map((n) => `${activeCoach}-${n}`).join(', ');
      const isMe = msg.actorId && user?.id && String(msg.actorId) === String(user.id);

      if (!isMe && labels) {
        if (msg.reason === 'locked') {
          pushToast('lock', `Seat ${labels} was just locked by another passenger.`);
        } else if (msg.reason === 'booked') {
          pushToast('booked', `Seat ${labels} was just permanently booked.`);
        } else if (msg.reason === 'released' || msg.reason === 'expired' || msg.reason === 'cancelled') {
          const hitWatched = (msg.seatNumbers || []).some((n) => watchedSeatsRef.current.includes(n));
          if (hitWatched) {
            playAlertChime();
            pushToast('notify', `Alert! Your watched seat ${labels} is now AVAILABLE!`);
          } else {
            pushToast('release', `Seat ${labels} was just released and is now available.`);
          }
        }
      }

      fetchSeats(true);
    };

    socket.on('seats:updated', handleUpdate);
    return () => {
      socket.emit('coach:leave', payload);
      socket.off('seats:updated', handleUpdate);
    };
  }, [socket, trainNumber, journeyDate, activeCoach, fetchSeats, user?.id, pushToast]);

  useEffect(() => {
    const id = setInterval(() => fetchSeats(true), 15000);
    return () => clearInterval(id);
  }, [fetchSeats]);

  // Release any seat locks held on this coach if user exits/closes tab or navigates back
  useEffect(() => {
    const handlePageHide = () => {
      if (navigatingToCheckoutRef.current || myLockedNumsRef.current.length === 0) return;
      releaseSeatsBeacon({
        trainNumber,
        journeyDate,
        coach: activeCoach,
        seatNumbers: myLockedNumsRef.current,
      });
    };

    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      const seatPath = `/train/${trainNumber}/seats`;
      const heldSeats = [...myLockedNumsRef.current];
      setTimeout(() => {
        if (
          !navigatingToCheckoutRef.current &&
          heldSeats.length > 0 &&
          window.location.pathname !== '/checkout' &&
          !window.location.pathname.startsWith(seatPath)
        ) {
          releaseSeatsBeacon({
            trainNumber,
            journeyDate,
            coach: activeCoach,
            seatNumbers: heldSeats,
          });
        }
      }, 60);
    };
  }, [trainNumber, journeyDate, activeCoach]);

  const handleBackToTrains = async () => {
    if (myLockedNumsRef.current.length > 0) {
      try {
        await api.post('/seats/release', {
          trainNumber,
          journeyDate,
          coach: activeCoach,
          seatNumbers: myLockedNumsRef.current,
        });
        myLockedNumsRef.current = [];
      } catch {
        // ignore
      }
    }
    navigate('/');
  };

  const handleCoachSwitch = (cls, coach) => {
    setAlert(null);
    setSelectedSeats([]);
    setWatchedSeats([]);
    setActiveCoach(coach);
    setSearchParams({
      date: journeyDate,
      class: cls.code,
      coach,
      from: fromParam,
      to: toParam,
    });
  };

  const handleToggleSeat = (seat) => {
    setAlert(null);
    setSelectedSeats((prev) => {
      if (prev.includes(seat.seatNumber)) {
        return prev.filter((n) => n !== seat.seatNumber);
      }
      if (prev.length >= 4) {
        setAlert({ type: 'warning', text: 'You can select up to 4 seats per booking.' });
        return prev;
      }
      return [...prev, seat.seatNumber].sort((a, b) => a - b);
    });
  };

  const handleLockedSeatClick = (seat, remainingSec) => {
    const alreadyWatching = watchedSeats.includes(seat.seatNumber);
    setAlert({
      type: 'error',
      seatNumber: seat.seatNumber,
      seatLabel: seat.seatLabel,
      alreadyWatching,
      text: `Seat ${seat.seatLabel} is already occupied by another passenger. Please try again in ${formatMmSs(remainingSec)} or choose an available seat.`,
    });
  };

  const handleToggleWatchSeat = (seatNumber, seatLabel) => {
    setWatchedSeats((prev) => {
      const exists = prev.includes(seatNumber);
      if (exists) {
        pushToast('release', `Stopped watching seat ${seatLabel}.`);
        setAlert((a) => (a && a.seatNumber === seatNumber ? { ...a, alreadyWatching: false } : a));
        return prev.filter((n) => n !== seatNumber);
      }
      pushToast('notify', `Alert enabled! We'll chime & notify you the moment ${seatLabel} frees up.`);
      setAlert((a) => (a && a.seatNumber === seatNumber ? { ...a, alreadyWatching: true } : a));
      return [...prev, seatNumber];
    });
  };

  const handleBookTogether = (groupSize) => {
    if (!seatsData?.seats?.length) return;
    const isChair = seatsData.classCode === 'CC' || seatsData.classCode === 'EC';
    const baySize = isChair ? 5 : seatsData.classCode === '1A' ? 2 : seatsData.classCode === '2A' ? 6 : 8;

    let chosen = null;
    for (let i = 0; i < seatsData.seats.length; i += baySize) {
      const bay = seatsData.seats.slice(i, i + baySize);
      const free = bay.filter((s) => s.status === 'available' || s.lockedByMe);
      if (free.length >= groupSize) {
        chosen = free.slice(0, groupSize).map((s) => s.seatNumber);
        break;
      }
    }

    if (!chosen) {
      const anyFree = seatsData.seats.filter((s) => s.status === 'available' || s.lockedByMe);
      if (anyFree.length >= groupSize) {
        chosen = anyFree.slice(0, groupSize).map((s) => s.seatNumber);
        pushToast('lock', `No single bay had ${groupSize} free seats — picked the closest available seats.`);
      } else {
        setAlert({ type: 'warning', text: `Only ${anyFree.length} seat(s) free in Coach ${activeCoach}. Try another coach.` });
        return;
      }
    } else {
      pushToast('notify', `Selected ${groupSize} adjacent seat(s) together in the same bay!`);
    }

    setSelectedSeats(chosen.sort((a, b) => a - b));
    setAlert(null);
  };

  const handleLockAndContinue = async () => {
    if (selectedSeats.length === 0) {
      setAlert({ type: 'warning', text: 'Please pick at least one seat first.' });
      return;
    }

    setLocking(true);
    setAlert(null);
    try {
      const { data } = await api.post('/seats/lock', {
        trainNumber,
        journeyDate,
        coach: activeCoach,
        seatNumbers: selectedSeats,
        demoShortLock,
      });

      const from = train?.segmentFrom?.code || fromParam || train?.source?.code || '';
      const to = train?.segmentTo?.code || toParam || train?.destination?.code || '';

      navigatingToCheckoutRef.current = true;
      navigate(`/checkout`, {
        state: {
          train,
          journeyDate,
          coach: activeCoach,
          classCode: seatsData.classCode,
          classLabel: seatsData.classLabel,
          farePerSeat: seatsData.fare,
          fromCode: from,
          toCode: to,
          segmentFrom: train?.segmentFrom || train?.source,
          segmentTo: train?.segmentTo || train?.destination,
          segmentDeparture: train?.segmentDeparture || train?.departureTime,
          segmentArrival: train?.segmentArrival || train?.arrivalTime,
          segmentDuration: train?.segmentDuration || train?.duration,
          segmentDistanceKm: train?.segmentDistanceKm || train?.distanceKm,
          boardingPlatform: train?.boardingPlatform || train?.segmentFrom?.platform || 1,
          quota: quotaParam,
          lockedSeats: data.seats,
          lockExpiresAt: data.lockExpiresAt,
          demoShortLock: data.demoShortLock,
        },
      });
    } catch (err) {
      const d = err.response?.data;
      setAlert({
        type: 'error',
        seatNumber: d?.seatNumber,
        seatLabel: d?.seatLabel,
        alreadyWatching: d?.seatNumber ? watchedSeats.includes(d.seatNumber) : false,
        text: d?.message || 'Unable to lock selected seat(s). Please try again.',
      });
      fetchSeats(true);
    } finally {
      setLocking(false);
    }
  };

  const handleReleaseMyLocks = async () => {
    setReleasing(true);
    try {
      const { data } = await api.post('/seats/release', {
        trainNumber,
        journeyDate,
        coach: activeCoach,
      });
      myLockedNumsRef.current = [];
      setSelectedSeats([]);
      setAlert({ type: 'success', text: data.message });
      fetchSeats(true);
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Failed to release seat lock.' });
    } finally {
      setReleasing(false);
    }
  };

  const myLockedSeats = seatsData?.seats?.filter((s) => s.lockedByMe) || [];
  const earliestMyLockExpiry = myLockedSeats.length > 0 ? myLockedSeats[0].lockExpiresAt : null;
  const estFare = seatsData ? seatsData.fare * selectedSeats.length : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-7">
      {/* Live Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed top-20 right-4 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)]">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-xl backdrop-blur-md animate-fade-up ${
                t.type === 'notify'
                  ? 'border-emerald-300 bg-emerald-600 text-white'
                  : t.type === 'lock'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : t.type === 'booked'
                      ? 'border-slate-300 bg-slate-800 text-white'
                      : 'border-teal-200 bg-white text-rail-900'
              }`}
            >
              {t.type === 'notify' ? (
                <BellRing className="h-4 w-4 shrink-0 mt-0.5" />
              ) : t.type === 'lock' ? (
                <Lock className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              ) : (
                <Unlock className="h-4 w-4 shrink-0 mt-0.5 text-teal-600" />
              )}
              <span className="flex-1 leading-snug">{t.text}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <button
          type="button"
          onClick={handleBackToTrains}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-rail-900 transition"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Trains
        </button>

        <div className="flex items-center gap-3">
          {earliestMyLockExpiry && (
            <LockTimer
              expiresAt={earliestMyLockExpiry}
              label="Your lock expires in"
              onExpire={() => {
                setAlert({
                  type: 'warning',
                  text: 'Your seat lock expired. Seats have been released to other users.',
                });
                fetchSeats(true);
              }}
            />
          )}
          <button
            type="button"
            onClick={() => fetchSeats(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-sm"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Seats
          </button>
        </div>
      </div>

      {/* Train Summary Banner (shows exact selected Start -> End segment & travel hours!) */}
      {train && (() => {
        const segFrom = train.segmentFrom || train.source;
        const segTo = train.segmentTo || train.destination;
        const segDep = train.segmentDeparture || train.departureTime;
        const segArr = train.segmentArrival || train.arrivalTime;
        const segDur = train.segmentDuration || train.duration;
        const segDist = train.segmentDistanceKm || train.distanceKm;
        const segPf = train.boardingPlatform || segFrom.platform || 1;
        const partial = segFrom.code !== train.source?.code || segTo.code !== train.destination?.code;

        return (
          <div className="rounded-2xl bg-gradient-to-r from-rail-900 via-rail-800 to-teal-800 text-white p-5 sm:p-6 mb-6 shadow-elevated">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className="font-mono text-xs font-bold bg-amber-400 text-rail-950 px-2 py-0.5 rounded">
                    #{train.trainNumber}
                  </span>
                  <span className="text-xs font-semibold text-teal-100">{train.type}</span>
                  <span className="rounded-full bg-emerald-500/25 border border-emerald-400/30 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-200">
                    Platform {segPf}
                  </span>
                  <span className="text-xs text-teal-200">• {journeyDate}</span>
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold">{train.name}</h1>

                {/* Selected Start -> End with Departure, Arrival & Exact Travel Hours */}
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                  <div className="rounded-xl bg-white/10 px-3 py-1.5">
                    <div className="font-mono font-extrabold text-amber-300 text-base leading-tight">{segDep}</div>
                    <div className="text-xs font-semibold text-white">
                      {segFrom.name} ({segFrom.code})
                    </div>
                  </div>
                  <div className="flex flex-col items-center px-1">
                    <span className="font-mono text-xs font-bold text-emerald-300">
                      {segDur}
                    </span>
                    <ArrowRight className="h-4 w-4 text-amber-300" />
                    <span className="font-mono text-[10px] text-teal-200">{segDist} km</span>
                  </div>
                  <div className="rounded-xl bg-white/10 px-3 py-1.5">
                    <div className="font-mono font-extrabold text-emerald-300 text-base leading-tight">
                      {segArr}
                      {train.segmentDayOffset > 0 && (
                        <span className="ml-1 text-[10px] text-amber-300 align-top">+{train.segmentDayOffset}d</span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-white">
                      {segTo.name} ({segTo.code})
                    </div>
                  </div>
                </div>

                {partial && (
                  <p className="mt-2 text-[11px] text-teal-200/80">
                    Full train route: {train.source.name} ({train.source.code}) → {train.destination.name} ({train.destination.code}) • {train.duration}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {train.classes.map((cls) =>
                  cls.coaches.map((coach) => {
                    const active = coach === activeCoach;
                    return (
                      <button
                        key={`${cls.code}-${coach}`}
                        type="button"
                        onClick={() => handleCoachSwitch(cls, coach)}
                        className={`rounded-xl px-4 py-2 text-xs font-bold transition border ${
                          active
                            ? 'bg-amber-400 border-amber-300 text-rail-950 shadow-md'
                            : 'bg-white/10 border-white/15 text-teal-50 hover:bg-white/20'
                        }`}
                      >
                        {coach} <span className="opacity-75">({cls.code})</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Alert Banner (with Notify Me button when seat is occupied!) */}
      {alert && (
        <div
          className={`mb-6 flex flex-wrap items-center gap-3 rounded-2xl border px-5 py-4 text-sm font-semibold shadow-sm animate-fade-up ${
            alert.type === 'error'
              ? 'border-red-300 bg-red-50 text-red-800'
              : alert.type === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          {alert.type === 'error' ? (
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
          ) : (
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" />
          )}
          <div className="flex-1 min-w-[200px]">{alert.text}</div>

          {alert.seatNumber && alert.type === 'error' && (
            <button
              type="button"
              onClick={() => handleToggleWatchSeat(alert.seatNumber, alert.seatLabel)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition shadow-sm ${
                alert.alreadyWatching
                  ? 'bg-purple-600 text-white hover:bg-purple-700'
                  : 'bg-rail-900 text-white hover:bg-rail-800'
              }`}
            >
              {alert.alreadyWatching ? (
                <>
                  <BellRing className="h-3.5 w-3.5" /> Watching {alert.seatLabel}
                </>
              ) : (
                <>
                  <Bell className="h-3.5 w-3.5" /> Notify Me When Free
                </>
              )}
            </button>
          )}

          <button type="button" onClick={() => setAlert(null)} className="text-xs underline opacity-75">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Coach Seat Map */}
        <div className="lg:col-span-8">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-lg font-extrabold text-rail-900">
                  Coach {activeCoach} — {seatsData?.classLabel || 'Select Coach'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click available seats to select (max 4). Click any red locked seat to set a <strong>Notify Me</strong> alert!
                </p>
              </div>
              {seatsData && (
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="text-teal-800 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-lg">
                    Quota: {quotaParam}
                  </span>
                  <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                    {seatsData.summary.available} AVL
                  </span>
                  <span className="text-red-700 bg-red-50 border border-red-200 px-2.5 py-1 rounded-lg">
                    {seatsData.summary.locked} LOCKED
                  </span>
                  <span className="text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg">
                    {seatsData.summary.booked} BOOKED
                  </span>
                </div>
              )}
            </div>

            {/* Book Together Smart Picker */}
            {!loading && seatsData && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/60 px-3.5 py-2.5">
                <span className="text-xs font-bold text-teal-900">
                  Family / Group? Auto-pick seats together:
                </span>
                <div className="flex items-center gap-1.5">
                  {[2, 3, 4].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => handleBookTogether(sz)}
                      className="rounded-lg bg-white border border-teal-300 px-3 py-1 text-xs font-bold text-teal-800 hover:bg-teal-600 hover:text-white transition"
                    >
                      {sz} Together
                    </button>
                  ))}
                </div>
              </div>
            )}

            {loading || !seatsData ? (
              <div className="py-16 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-rail-700 mx-auto" />
                <div className="mt-3 text-sm text-slate-500">Loading coach layout…</div>
              </div>
            ) : (
              <SeatMap
                seats={seatsData.seats}
                classCode={seatsData.classCode}
                selectedSeats={selectedSeats}
                watchedSeats={watchedSeats}
                onToggleSeat={handleToggleSeat}
                onLockedSeatClick={handleLockedSeatClick}
                tick={tick}
              />
            )}
          </div>
        </div>

        {/* Sticky Booking Summary Panel */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-elevated">
            <h3 className="text-base font-extrabold text-rail-900 flex items-center gap-2">
              <Users className="h-4 w-4 text-teal-600" />
              Selected Seats ({selectedSeats.length}/4)
            </h3>

            {selectedSeats.length === 0 ? (
              <div className="my-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-500">
                Select one or more green seats from the coach layout to lock them during checkout.
              </div>
            ) : (
              <div className="my-4 space-y-2">
                {selectedSeats.map((num) => {
                  const s = seatsData?.seats?.find((x) => x.seatNumber === num);
                  return (
                    <div
                      key={num}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
                    >
                      <div className="font-mono font-bold text-rail-900">
                        {activeCoach}-{num}{' '}
                        <span className="font-sans text-xs font-medium text-slate-500">
                          ({s?.berthType || 'Seat'})
                        </span>
                      </div>
                      <span className="font-mono font-semibold text-slate-700">
                        ₹{seatsData?.fare?.toLocaleString('en-IN')}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="border-t border-slate-100 pt-4 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Fare per seat</span>
                <span className="font-mono font-semibold">
                  ₹{(seatsData?.fare || 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-rail-900 pt-1">
                <span>Estimated Base Fare</span>
                <span className="font-mono">₹{estFare.toLocaleString('en-IN')}</span>
              </div>
              <p className="text-[11px] text-slate-400">Exact route fare &amp; GST calculated at checkout.</p>
            </div>

            {/* Dev-only 1-Minute Demo Lock Toggle */}
            {seatsData?.demoShortLockEnabled && (
              <label className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 cursor-pointer select-none">
                <span className="flex items-center gap-2 text-xs font-bold text-amber-900">
                  <Zap className="h-3.5 w-3.5 text-amber-600" />
                  1-Min Demo Lock Timer
                </span>
                <input
                  type="checkbox"
                  checked={demoShortLock}
                  onChange={(e) => setDemoShortLock(e.target.checked)}
                  className="h-4 w-4 accent-amber-600"
                />
              </label>
            )}

            <button
              type="button"
              disabled={selectedSeats.length === 0 || locking}
              onClick={handleLockAndContinue}
              className="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 px-5 py-3.5 text-sm font-bold text-white shadow-md hover:from-emerald-700 hover:via-teal-700 hover:to-cyan-700 transition disabled:opacity-50"
            >
              {locking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  Lock Seat{selectedSeats.length > 1 ? 's' : ''} ({demoShortLock ? '1 Min' : '10 Min'}) &amp; Continue
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            {myLockedSeats.length > 0 && (
              <button
                type="button"
                disabled={releasing}
                onClick={handleReleaseMyLocks}
                className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition"
              >
                <Unlock className="h-3.5 w-3.5" />
                {releasing ? 'Releasing…' : 'Release My Locked Seat(s)'}
              </button>
            )}
          </div>

          {watchedSeats.length > 0 && (
            <div className="rounded-2xl border border-purple-200 bg-purple-50 p-4 text-xs text-purple-900">
              <div className="font-bold flex items-center gap-1.5 mb-1">
                <BellRing className="h-4 w-4 text-purple-600" />
                Watching {watchedSeats.length} Seat(s)
              </div>
              <p className="text-purple-700">
                Seats: <strong className="font-mono">{watchedSeats.map((n) => `${activeCoach}-${n}`).join(', ')}</strong>. You’ll hear a chime the instant they become free!
              </p>
            </div>
          )}

          <div className="rounded-2xl border border-rail-100 bg-rail-50 p-4 text-xs text-rail-800 space-y-2 leading-relaxed">
            <div className="font-bold flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Smart Seat Protection
            </div>
            <ul className="list-disc pl-4 space-y-1 text-rail-700">
              <li>Locked seats are held exclusively for 10 min (or 1 min in Demo mode).</li>
              <li>Going back, closing the tab, or dropping connection <strong>auto-releases</strong> the seat immediately.</li>
              <li>Others get live toast updates &amp; optional <strong>Notify Me</strong> alerts with chime.</li>
            </ul>
          </div>
        </aside>
      </div>

      {/* Mobile-Comfortable Sticky Bottom Checkout Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 lg:hidden border-t border-slate-200 bg-white/95 backdrop-blur-md px-4 py-3 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500 truncate">
              {selectedSeats.length === 0
                ? 'Tap green seats to select'
                : `${selectedSeats.length} seat(s): ${selectedSeats.map((n) => `${activeCoach}-${n}`).join(', ')}`}
            </div>
            <div className="font-mono text-lg font-extrabold text-rail-900">
              ₹{estFare.toLocaleString('en-IN')}
            </div>
          </div>
          <button
            type="button"
            disabled={selectedSeats.length === 0 || locking}
            onClick={handleLockAndContinue}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-3 text-xs font-bold text-white shadow-md disabled:opacity-50 shrink-0"
          >
            {locking ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <Lock className="h-3.5 w-3.5" />
                Lock ({demoShortLock ? '1m' : '10m'})
              </>
            )}
          </button>
        </div>
      </div>
      {/* Bottom spacer for mobile bar */}
      <div className="h-20 lg:hidden" />
    </div>
  );
}
