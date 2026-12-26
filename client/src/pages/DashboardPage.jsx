import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MapPin,
  CalendarDays,
  ArrowLeftRight,
  Search,
  TrainFront,
  Ticket,
  ShieldCheck,
  Loader2,
  X,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import TrainCard from '../components/TrainCard';
import UpcomingPanel from '../components/UpcomingPanel';
import UpcomingAlertBar from '../components/UpcomingAlertBar';
import LockTimer from '../components/LockTimer';
import StationInput from '../components/StationInput';

const TRAIN_TYPES = [
  'All',
  'Vande Bharat',
  'Rajdhani',
  'Shatabdi',
  'Duronto',
  'Superfast',
  'Garib Rath',
  'Mail/Express',
];

const todayStr = () => new Date().toISOString().slice(0, 10);

export default function DashboardPage() {
  const navigate = useNavigate();
  const { socket } = useAuth();

  const [stations, setStations] = useState([]);
  const [fromCode, setFromCode] = useState('');
  const [toCode, setToCode] = useState('');
  const [journeyDate, setJourneyDate] = useState(todayStr());
  const [searchText, setSearchText] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [sortBy, setSortBy] = useState('earliest');
  const [quota, setQuota] = useState('General');

  const [trains, setTrains] = useState([]);
  const [totalTrains, setTotalTrains] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingTrains, setLoadingTrains] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [boardStation, setBoardStation] = useState('NDLS');
  const [departures, setDepartures] = useState([]);
  const [nextAlerts, setNextAlerts] = useState([]);
  const [serverTimeIst, setServerTimeIst] = useState('');
  const [loadingBoard, setLoadingBoard] = useState(true);

  const [activeLocks, setActiveLocks] = useState([]);

  // Load stations & active user seat locks
  useEffect(() => {
    const loadInit = async () => {
      try {
        const [stRes, lockRes] = await Promise.all([
          api.get('/trains/stations'),
          api.get('/seats/my-locks'),
        ]);
        setStations(stRes.data.stations || []);
        setActiveLocks(lockRes.data.locks || []);
      } catch (err) {
        console.error(err);
      }
    };
    loadInit();
  }, []);

  const fetchTrains = useCallback(
    async (overrides = {}, append = false) => {
      if (append) setLoadingMore(true);
      else setLoadingTrains(true);
      try {
        const nextPage = overrides.page ?? 1;
        const params = {
          date: overrides.date ?? journeyDate,
          page: nextPage,
          limit: 20,
        };
        const f = overrides.from !== undefined ? overrides.from : fromCode;
        const t = overrides.to !== undefined ? overrides.to : toCode;
        const q = overrides.q !== undefined ? overrides.q : searchText;
        const c = overrides.classCode !== undefined ? overrides.classCode : classFilter;
        const ty = overrides.type !== undefined ? overrides.type : typeFilter;
        const sb = overrides.sort !== undefined ? overrides.sort : sortBy;

        if (f) params.from = f;
        if (t) params.to = t;
        if (q.trim()) params.q = q.trim();
        if (c) params.classCode = c;
        if (ty && ty !== 'All') params.type = ty;
        if (sb) params.sort = sb;

        const { data } = await api.get('/trains', { params });
        setTrains((prev) => (append ? [...prev, ...(data.trains || [])] : data.trains || []));
        setTotalTrains(data.total ?? (data.trains || []).length);
        setPage(data.page || nextPage);
        setHasMore(Boolean(data.hasMore));
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingTrains(false);
        setLoadingMore(false);
      }
    },
    [fromCode, toCode, journeyDate, searchText, classFilter, typeFilter, sortBy]
  );

  useEffect(() => {
    fetchTrains();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchUpcoming = useCallback(async (stationCode) => {
    setLoadingBoard(true);
    try {
      const { data } = await api.get('/trains/upcoming', {
        params: { station: stationCode, limit: 10 },
      });
      setDepartures(data.departures || []);
      setNextAlerts(data.nextAlerts || (data.departures || []).slice(0, 3));
      setServerTimeIst(data.serverTimeIst || '');
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingBoard(false);
    }
  }, []);

  useEffect(() => {
    fetchUpcoming(boardStation);
    const id = setInterval(() => fetchUpcoming(boardStation), 60000);
    return () => clearInterval(id);
  }, [boardStation, fetchUpcoming]);

  // Listen to real-time Admin delay & platform change broadcasts
  useEffect(() => {
    if (!socket) return undefined;
    const handleStatus = () => {
      fetchUpcoming(boardStation);
      fetchTrains();
    };
    socket.on('train:status-updated', handleStatus);
    return () => socket.off('train:status-updated', handleStatus);
  }, [socket, boardStation, fetchUpcoming, fetchTrains]);

  const handleSwap = () => {
    const oldFrom = fromCode;
    const oldTo = toCode;
    setFromCode(oldTo);
    setToCode(oldFrom);
    if (oldTo) setBoardStation(oldTo);
  };

  const handleSearch = (e) => {
    e.preventDefault();
    if (fromCode) setBoardStation(fromCode);
    fetchTrains();
  };

  const handleClearFilters = () => {
    setFromCode('');
    setToCode('');
    setSearchText('');
    setClassFilter('');
    setTypeFilter('All');
    setSortBy('earliest');
    fetchTrains({ from: '', to: '', q: '', classCode: '', type: 'All', sort: 'earliest' });
  };

  const handleBookClass = (train, cls) => {
    const from = fromCode || train.segmentFrom?.code || train.source.code;
    const to = toCode || train.segmentTo?.code || train.destination.code;
    navigate(
      `/train/${train.trainNumber}/seats?date=${journeyDate}&class=${cls.code}&coach=${cls.coaches[0]}&from=${from}&to=${to}&quota=${quota}`
    );
  };

  const handleSelectUpcoming = (dep) => {
    navigate(
      `/train/${dep.trainNumber}/seats?date=${journeyDate}&from=${dep.fromStation.code}&to=${dep.destination.code}&quota=${quota}`
    );
  };

  const popularRoutes = [
    { label: 'New Delhi → Mumbai', from: 'NDLS', to: 'MMCT' },
    { label: 'Mumbai → Goa', from: 'CSMT', to: 'MAO' },
    { label: 'Pune → Mumbai', from: 'PUNE', to: 'CSMT' },
    { label: 'Chennai → Mysuru', from: 'MAS', to: 'MYS' },
    { label: 'Mumbai → Gandhinagar', from: 'MMCT', to: 'GNC' },
    { label: 'Howrah → NJP', from: 'HWH', to: 'NJP' },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      {/* Top Alert Banner: Next 2-3 Upcoming Trains with Platform & Live Status */}
      <UpcomingAlertBar
        station={boardStation}
        serverTimeIst={serverTimeIst}
        nextAlerts={nextAlerts}
        onSelectTrain={handleSelectUpcoming}
      />

      {/* Active seat lock reminder banner */}
      {activeLocks.length > 0 && (
        <div className="mb-6 rounded-2xl border border-saffron-300 bg-saffron-50 p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm animate-fade-up">
          <div className="flex items-center gap-4">
            <LockTimer expiresAt={activeLocks[0].lockExpiresAt} label="Active seat hold" />
            <div>
              <div className="text-sm font-bold text-rail-900">
                You have {activeLocks[0].seats.length} locked seat(s) on Train #{activeLocks[0].trainNumber}
              </div>
              <div className="text-xs text-slate-600">
                Coach {activeLocks[0].coach}:{' '}
                <strong className="font-mono">
                  {activeLocks[0].seats.map((s) => s.seatLabel).join(', ')}
                </strong>{' '}
                • Complete OTP verification before timer expires!
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              navigate(
                `/train/${activeLocks[0].trainNumber}/seats?date=${activeLocks[0].journeyDate}&coach=${activeLocks[0].coach}&class=${activeLocks[0].classCode}`
              )
            }
            className="rounded-xl bg-rail-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-rail-800 transition"
          >
            Resume Booking
          </button>
        </div>
      )}

      {/* Main Split Grid: Left (Journey Options + Train Results) | Right (Live Upcoming Trains) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* Hero 3-Option Journey Planner */}
          <section className="rounded-3xl bg-gradient-to-br from-rail-900 via-rail-800 to-rail-950 text-white p-6 sm:p-8 shadow-elevated relative overflow-hidden">
            <div className="absolute inset-0 bg-rail-grid opacity-40 pointer-events-none" />
            <div className="absolute -right-16 -top-16 h-60 w-60 rounded-full bg-saffron-500/20 blur-3xl pointer-events-none" />

            <div className="relative z-10">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-saffron-500/20 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-saffron-300">
                    Plan Your Journey
                  </span>
                  <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight">
                    Where are you travelling today?
                  </h1>
                </div>
                <div className="hidden sm:flex items-center gap-2 text-xs text-rail-200 bg-white/10 px-3 py-1.5 rounded-xl">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  10-Min Atomic Seat Lock
                </div>
              </div>

              {/* Three Journey Options Form: Start -> End -> Date */}
              <form onSubmit={handleSearch} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  {/* Option 1: Journey Start (Searchable Autocomplete) */}
                  <div className="md:col-span-4">
                    <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rail-200 mb-1.5">
                      <MapPin className="h-3.5 w-3.5 text-amber-400" />
                      1. Journey Start
                    </label>
                    <StationInput
                      stations={stations}
                      value={fromCode}
                      onChange={(code) => {
                        setFromCode(code);
                        if (code) setBoardStation(code);
                      }}
                      allLabel="All Origin Stations"
                    />
                  </div>

                  {/* Swap button */}
                  <div className="hidden md:flex md:col-span-1 justify-center pb-1">
                    <button
                      type="button"
                      onClick={handleSwap}
                      title="Swap Start & End stations"
                      className="h-10 w-10 rounded-full border border-white/20 bg-white/10 hover:bg-amber-500 hover:border-amber-400 flex items-center justify-center text-white transition"
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Option 2: Journey End (Searchable Autocomplete) */}
                  <div className="md:col-span-4">
                    <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rail-200 mb-1.5">
                      <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                      2. Journey End
                    </label>
                    <StationInput
                      stations={stations}
                      value={toCode}
                      onChange={setToCode}
                      allLabel="All Destinations"
                    />
                  </div>

                  {/* Option 3: Travel Date */}
                  <div className="md:col-span-3">
                    <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rail-200 mb-1.5">
                      <CalendarDays className="h-3.5 w-3.5 text-sky-400" />
                      3. Journey Date
                    </label>
                    <input
                      type="date"
                      min={todayStr()}
                      value={journeyDate}
                      onChange={(e) => setJourneyDate(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-white text-rail-900 px-3 py-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-saffron-400"
                    />
                  </div>
                </div>

                {/* Secondary quick filter + CTA */}
                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <div className="relative flex-1">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="Filter by train number (e.g. 12951) or name (Rajdhani, Vande Bharat)…"
                      className="w-full rounded-xl border border-white/15 bg-white/95 text-slate-900 pl-10 pr-4 py-3 text-sm outline-none focus:ring-2 focus:ring-saffron-400"
                    />
                  </div>
                  <select
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                    className="rounded-xl border border-white/15 bg-white/95 text-slate-900 px-3.5 py-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-saffron-400"
                  >
                    <option value="">All Classes</option>
                    <option value="1A">AC First (1A)</option>
                    <option value="2A">AC 2 Tier (2A)</option>
                    <option value="3A">AC 3 Tier (3A)</option>
                    <option value="SL">Sleeper (SL)</option>
                    <option value="CC">Chair Car (CC)</option>
                    <option value="EC">Exec Chair (EC)</option>
                  </select>
                  <select
                    value={quota}
                    onChange={(e) => setQuota(e.target.value)}
                    className="rounded-xl border border-white/15 bg-white/95 text-slate-900 px-3.5 py-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-amber-400"
                  >
                    <option value="General">General Quota</option>
                    <option value="Tatkal">Tatkal (+25%)</option>
                    <option value="Ladies">Ladies Quota</option>
                  </select>
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-6 py-3 text-sm font-bold text-rail-950 shadow-lg hover:from-amber-400 hover:to-amber-500 transition shrink-0"
                  >
                    <Search className="h-4 w-4" />
                    Search Trains
                  </button>
                </div>
              </form>

              {/* Popular Quick Routes */}
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-rail-300 font-medium">Popular:</span>
                {popularRoutes.map((r) => (
                  <button
                    key={r.label}
                    type="button"
                    onClick={() => {
                      setFromCode(r.from);
                      setToCode(r.to);
                      setBoardStation(r.from);
                      fetchTrains({ from: r.from, to: r.to });
                    }}
                    className="rounded-full border border-white/15 bg-white/10 hover:bg-white/20 px-3 py-1 font-semibold text-rail-100 transition"
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 3 Quick Action Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={handleClearFilters}
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-card hover:border-saffron-400 transition"
            >
              <div className="h-10 w-10 rounded-xl bg-rail-50 text-rail-800 flex items-center justify-center">
                <TrainFront className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-rail-900">5,200+ All-India Trains</div>
                <div className="text-xs text-slate-500">19 Vande Bharat &amp; full network</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => navigate('/bookings')}
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-card hover:border-saffron-400 transition"
            >
              <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Ticket className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-rail-900">My Bookings</div>
                <div className="text-xs text-slate-500">E-tickets & locked seats</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => navigate('/pnr')}
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-card hover:border-saffron-400 transition"
            >
              <div className="h-10 w-10 rounded-xl bg-saffron-50 text-saffron-600 flex items-center justify-center">
                <Search className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-rail-900">Check PNR Status</div>
                <div className="text-xs text-slate-500">Instant 10-digit lookup</div>
              </div>
            </button>
          </div>

          {/* Train-Type Filter Chips (scroll smoothly on mobile) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {TRAIN_TYPES.map((t) => {
              const active = typeFilter === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTypeFilter(t);
                    fetchTrains({ type: t });
                  }}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition border ${
                    active
                      ? t === 'Vande Bharat'
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                        : 'bg-rail-900 border-rail-900 text-white shadow-sm'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-teal-400 hover:text-teal-800'
                  }`}
                >
                  {t === 'Vande Bharat' ? '⚡ Vande Bharat' : t}
                </button>
              );
            })}
          </div>

          {/* Results Header + Sort */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div>
              <h2 className="text-lg font-extrabold text-rail-900">
                {loadingTrains
                  ? 'Searching trains…'
                  : `${totalTrains.toLocaleString('en-IN')} Train${totalTrains === 1 ? '' : 's'} Found`}
              </h2>
              <p className="text-xs text-slate-500">
                {fromCode || toCode
                  ? `Showing ${trains.length} of ${totalTrains.toLocaleString('en-IN')} on ${fromCode || 'Any'} → ${toCode || 'Any'} (${journeyDate})`
                  : `Showing ${trains.length} of ${totalTrains.toLocaleString('en-IN')} ${typeFilter === 'All' ? 'All-India' : typeFilter} trains (${journeyDate})`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value);
                  fetchTrains({ sort: e.target.value });
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-teal-500"
              >
                <option value="earliest">Sort: Earliest Departure</option>
                <option value="fastest">Sort: Fastest Duration</option>
                <option value="cheapest">Sort: Lowest Fare</option>
                <option value="available">Sort: Most Available</option>
              </select>
              {(fromCode || toCode || searchText || classFilter || typeFilter !== 'All') && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  <X className="h-3.5 w-3.5" /> Clear
                </button>
              )}
            </div>
          </div>

          {/* Train List */}
          {loadingTrains ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-rail-700 mx-auto" />
              <div className="mt-3 text-sm font-semibold text-slate-600">Fetching live train availability…</div>
            </div>
          ) : trains.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <TrainFront className="h-10 w-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-800">No direct trains match your filter</h3>
              <p className="text-sm text-slate-500 mt-1">
                Try clearing the station filter or selecting one of the popular routes above.
              </p>
              <button
                type="button"
                onClick={handleClearFilters}
                className="mt-4 rounded-xl bg-rail-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-rail-800"
              >
                Show All Trains
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {trains.map((train) => (
                <TrainCard
                  key={train.trainNumber}
                  train={train}
                  journeyDate={journeyDate}
                  quota={quota}
                  onBookClass={handleBookClass}
                />
              ))}

              {hasMore && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => fetchTrains({ page: page + 1 }, true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-teal-300 bg-white px-7 py-3 text-sm font-bold text-teal-800 shadow-sm hover:bg-teal-50 transition disabled:opacity-60"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading more trains…
                      </>
                    ) : (
                      `Load More Trains (${(totalTrains - trains.length).toLocaleString('en-IN')} remaining)`
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Sidebar: Live Upcoming Trains Board */}
        <div className="lg:col-span-4 lg:sticky lg:top-24">
          <UpcomingPanel
            station={boardStation}
            stations={stations}
            onStationChange={setBoardStation}
            departures={departures}
            serverTimeIst={serverTimeIst}
            loading={loadingBoard}
            onRefresh={() => fetchUpcoming(boardStation)}
            onSelectTrain={handleSelectUpcoming}
          />
        </div>
      </div>
    </div>
  );
}
