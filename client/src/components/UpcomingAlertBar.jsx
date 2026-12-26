import { Bell, Clock, ArrowRight, AlertTriangle } from 'lucide-react';

const formatAway = (mins) => {
  if (mins <= 0) return 'Arriving now';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `in ${m}m`;
  if (m === 0) return `in ${h}h`;
  return `in ${h}h ${m}m`;
};

export default function UpcomingAlertBar({ station, serverTimeIst, nextAlerts, onSelectTrain }) {
  if (!nextAlerts || nextAlerts.length === 0) return null;

  return (
    <section className="mb-6 rounded-2xl border border-amber-300/70 bg-gradient-to-r from-[#072a2b] via-[#0c3f3d] to-[#083032] text-white p-4 sm:p-5 shadow-elevated animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300">
            <Bell className="h-4 w-4 animate-bounce" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-[0.16em] text-amber-300">
                Live Next Train Alerts — {station}
              </span>
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400 animate-live-dot" />
            </div>
            <p className="text-[11px] text-teal-200/80">
              Showing the next {nextAlerts.length} departing train{nextAlerts.length > 1 ? 's' : ''} with platform info (Now IST {serverTimeIst || '--:--'})
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {nextAlerts.slice(0, 3).map((d, idx) => {
          const isDelayed = d.delayMinutes > 0 || d.liveStatus === 'Delayed';
          const isPlatChanged = d.platformChanged || d.liveStatus === 'Platform Changed';
          return (
            <button
              key={`${d.trainNumber}-${idx}`}
              type="button"
              onClick={() => onSelectTrain(d)}
              className={`group text-left rounded-xl border p-3.5 transition-all hover:-translate-y-0.5 ${
                idx === 0
                  ? 'border-amber-300/60 bg-white/12 hover:bg-white/18'
                  : 'border-white/15 bg-white/[0.07] hover:bg-white/12'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-bold bg-amber-400 text-rail-950 px-1.5 py-0.5 rounded">
                      #{d.trainNumber}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        isPlatChanged
                          ? 'bg-rose-500/90 text-white'
                          : 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/30'
                      }`}
                    >
                      PF {d.platform}
                      {isPlatChanged ? ' (Updated)' : ''}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-bold text-white truncate group-hover:text-amber-200 transition">
                    {d.name}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="font-mono text-lg font-extrabold leading-none text-white tabular-nums">
                    {d.departureTime}
                  </div>
                  <div className="mt-1 flex items-center justify-end gap-1 text-[11px] font-semibold text-emerald-300">
                    <Clock className="h-3 w-3" />
                    {formatAway(d.minsUntil)}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-teal-100/85">
                <span className="flex items-center gap-1 truncate">
                  <span className="font-mono font-semibold">{d.fromStation.code}</span>
                  <ArrowRight className="h-3 w-3 text-amber-300 shrink-0" />
                  <span className="truncate">{d.destination.city}</span>
                </span>
                {isDelayed ? (
                  <span className="inline-flex items-center gap-1 font-bold text-rose-300 shrink-0">
                    <AlertTriangle className="h-3 w-3" /> +{d.delayMinutes}m late
                  </span>
                ) : (
                  <span className="font-semibold text-amber-200 group-hover:underline shrink-0">
                    Book →
                  </span>
                )}
              </div>
              {d.statusNote && (
                <div className="mt-1.5 text-[10px] font-medium text-amber-200/90 truncate border-t border-white/10 pt-1">
                  Note: {d.statusNote}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
