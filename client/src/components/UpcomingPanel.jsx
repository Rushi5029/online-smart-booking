import { Radio, ArrowRight, Clock, RefreshCw } from 'lucide-react';
import StationInput from './StationInput';

const formatCountdown = (mins) => {
  if (mins <= 0) return 'Departing';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `in ${m}m`;
  return `in ${h}h ${m}m`;
};

const statusBadge = (status) => {
  if (status === 'Cancelled' || status?.startsWith('Delayed')) {
    return 'bg-rose-500/20 text-rose-200 border-rose-400/35';
  }
  if (status === 'Platform Changed') {
    return 'bg-amber-500/25 text-amber-200 border-amber-400/40';
  }
  if (status === 'Arriving Soon' || status === 'Boarding Soon') {
    return 'bg-amber-500/20 text-amber-300 border-amber-400/30';
  }
  if (status === 'On Time') return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30';
  return 'bg-sky-500/20 text-sky-200 border-sky-400/30';
};

export default function UpcomingPanel({
  station,
  stations,
  onStationChange,
  departures,
  serverTimeIst,
  loading,
  onRefresh,
  onSelectTrain,
}) {
  return (
    <aside className="rounded-2xl bg-rail-900 text-white shadow-elevated overflow-hidden border border-rail-800 flex flex-col">
      {/* Board Header */}
      <div className="bg-gradient-to-br from-rail-900 via-rail-800 to-rail-950 p-5 border-b border-white/10">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
            </span>
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
              Live Upcoming Trains
            </span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-lg p-1.5 text-rail-200 hover:bg-white/10 hover:text-white transition"
            title="Refresh live departures"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <label className="block text-xs font-medium text-rail-200 mb-1.5">
          Departing From Station (Type to search)
        </label>
        <StationInput
          stations={stations}
          value={station}
          onChange={onStationChange}
          allowAll={false}
          variant="dark"
          placeholder="Search city or code (e.g. PUNE, NDLS)…"
        />

        <div className="mt-3 flex items-center justify-between text-[11px] text-rail-300 font-mono">
          <span className="flex items-center gap-1.5">
            <Radio className="h-3 w-3 text-saffron-300" />
            IRCTC Live Board
          </span>
          <span>IST {serverTimeIst || '--:--'}</span>
        </div>
      </div>

      {/* Departure Rows */}
      <div className="divide-y divide-white/10 max-h-[540px] overflow-y-auto">
        {loading && departures.length === 0 ? (
          <div className="p-6 text-center text-sm text-rail-300">Loading upcoming departures…</div>
        ) : departures.length === 0 ? (
          <div className="p-6 text-center text-sm text-rail-300">
            No upcoming trains departing from <strong className="text-white">{station}</strong>.
          </div>
        ) : (
          departures.map((d) => (
            <button
              key={`${d.trainNumber}-${d.departureTime}`}
              type="button"
              onClick={() => onSelectTrain(d)}
              className="w-full text-left p-4 hover:bg-white/[0.06] transition group"
            >
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-saffron-300 bg-saffron-500/15 px-1.5 py-0.5 rounded">
                      {d.trainNumber}
                    </span>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${statusBadge(d.status)}`}>
                      {d.status}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white truncate group-hover:text-saffron-200 transition">
                    {d.name}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-lg font-bold text-white leading-none tabular-nums">
                    {d.departureTime}
                  </div>
                  <div className="mt-1 flex items-center justify-end gap-1 text-[11px] font-medium text-emerald-300">
                    <Clock className="h-3 w-3" />
                    {formatCountdown(d.minsUntil)}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-rail-300 mt-2">
                <span className="flex items-center gap-1.5 truncate">
                  <span className="font-mono font-semibold text-rail-100">{d.fromStation.code}</span>
                  <ArrowRight className="h-3 w-3 text-saffron-400 shrink-0" />
                  <span className="truncate">
                    {d.destination.city} ({d.destination.code})
                  </span>
                </span>
                <span className={`shrink-0 font-mono text-[11px] px-1.5 py-0.5 rounded ml-2 ${
                  d.platformChanged
                    ? 'bg-rose-500 text-white font-bold'
                    : 'bg-white/10 text-rail-100'
                }`}>
                  PF {d.platform}
                </span>
              </div>
              {d.statusNote && (
                <div className="mt-1.5 text-[10px] text-amber-200/90 truncate">
                  • {d.statusNote}
                </div>
              )}
            </button>
          ))
        )}
      </div>

      <div className="px-4 py-3 bg-rail-950/70 border-t border-white/10 text-[11px] text-rail-300 flex items-center justify-between">
        <span>Click any train to view seats</span>
        <span className="text-saffron-300 font-semibold">10-min seat lock</span>
      </div>
    </aside>
  );
}
