import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, MapPin, Clock, TrainFront, ArrowRight } from 'lucide-react';

export default function RouteModal({ train, fromCode, toCode, onClose }) {
  useEffect(() => {
    if (!train) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [train, onClose]);

  if (!train) return null;

  const stops = train.stops || [];
  const boardCode = (fromCode || train.segmentFrom?.code || train.source?.code || '').toUpperCase();
  const dropCode = (toCode || train.segmentTo?.code || train.destination?.code || '').toUpperCase();
  const boardIdx = stops.findIndex((s) => s.code === boardCode);
  const dropIdx = stops.findIndex((s) => s.code === dropCode);

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-md p-2 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Route timetable for ${train.trainNumber} ${train.name}`}
    >
      <div
        className="w-full max-w-4xl h-[92vh] sm:h-[88vh] flex flex-col rounded-3xl bg-white dark:bg-[#0a1f22] shadow-2xl border border-slate-200 dark:border-teal-800/70 overflow-hidden animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Spacious Top Header with Prominent Close Button */}
        <div className="bg-gradient-to-r from-[#072a2b] via-[#0b4f4a] to-[#0f766e] text-white px-5 sm:px-8 py-5 sm:py-6 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-4 min-w-0">
            <div className="h-12 w-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0 mt-0.5">
              <TrainFront className="h-6 w-6 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="font-mono text-xs font-extrabold bg-amber-400 text-[#041618] px-2.5 py-0.5 rounded-md">
                  #{train.trainNumber}
                </span>
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-teal-100">
                  {train.type}
                </span>
                <span className="rounded-full bg-emerald-500/25 border border-emerald-400/30 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                  {stops.length} Total Stops
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold leading-tight">
                {train.name}
              </h2>
              <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-teal-100">
                <span className="font-semibold text-white">
                  {train.source?.name} ({train.source?.code})
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span className="font-semibold text-white">
                  {train.destination?.name} ({train.destination?.code})
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/15 hover:bg-red-500 hover:border-red-400 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-white transition shrink-0"
            aria-label="Close route timetable"
          >
            <X className="h-5 w-5" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-5 sm:px-8 py-3.5 bg-teal-50/80 dark:bg-[#0e2d31] border-b border-teal-100 dark:border-teal-800/70 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs shrink-0">
          <div>
            <div className="uppercase tracking-wider text-[10px] font-bold text-slate-500 dark:text-teal-300/70">Selected Segment</div>
            <div className="font-mono font-bold text-rail-900 dark:text-white mt-0.5">
              {boardCode} → {dropCode}
            </div>
          </div>
          <div>
            <div className="uppercase tracking-wider text-[10px] font-bold text-slate-500 dark:text-teal-300/70">Travel Time</div>
            <div className="flex items-center gap-1 font-mono font-bold text-teal-800 dark:text-amber-300 mt-0.5">
              <Clock className="h-3.5 w-3.5" />
              {train.segmentDuration || train.duration}
            </div>
          </div>
          <div>
            <div className="uppercase tracking-wider text-[10px] font-bold text-slate-500 dark:text-teal-300/70">Distance</div>
            <div className="flex items-center gap-1 font-mono font-bold text-rail-900 dark:text-white mt-0.5">
              <MapPin className="h-3.5 w-3.5 text-teal-600" />
              {train.segmentDistanceKm || train.distanceKm} km
            </div>
          </div>
          <div>
            <div className="uppercase tracking-wider text-[10px] font-bold text-slate-500 dark:text-teal-300/70">Full Train Journey</div>
            <div className="font-mono font-bold text-slate-700 dark:text-teal-100 mt-0.5">
              {train.duration} ({train.distanceKm} km)
            </div>
          </div>
        </div>

        {/* Full Scrollable Timetable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6">
          <div className="space-y-0">
            {stops.map((stop, idx) => {
              const isOrigin = idx === 0;
              const isDest = idx === stops.length - 1;
              const isBoard = idx === boardIdx;
              const isDrop = idx === dropIdx;
              const inSegment =
                boardIdx !== -1 && dropIdx !== -1 && idx >= boardIdx && idx <= dropIdx;

              return (
                <div key={`${stop.code}-${idx}`} className="relative flex gap-4 sm:gap-5 pb-4 last:pb-0">
                  {/* Track line */}
                  {!isDest && (
                    <div
                      className={`absolute left-[13px] top-7 bottom-0 w-[3px] rounded-full ${
                        inSegment && idx < dropIdx
                          ? 'bg-gradient-to-b from-emerald-500 to-teal-500'
                          : 'bg-slate-200 dark:bg-teal-900'
                      }`}
                    />
                  )}

                  {/* Station Node */}
                  <div className="relative z-10 mt-2 shrink-0">
                    <div
                      className={`h-7 w-7 rounded-full flex items-center justify-center border-2 text-[10px] font-mono font-bold shadow-sm ${
                        isBoard
                          ? 'border-emerald-600 bg-emerald-500 text-white ring-4 ring-emerald-200/70'
                          : isDrop
                            ? 'border-amber-600 bg-amber-500 text-rail-950 ring-4 ring-amber-200/70'
                            : inSegment
                              ? 'border-teal-500 bg-teal-100 text-teal-900'
                              : 'border-slate-300 bg-white text-slate-500 dark:bg-[#0f2c30] dark:border-teal-800 dark:text-teal-300'
                      }`}
                    >
                      {idx + 1}
                    </div>
                  </div>

                  {/* Stop Details Card */}
                  <div
                    className={`flex-1 rounded-2xl border px-4 sm:px-5 py-3.5 transition ${
                      isBoard
                        ? 'border-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/50 dark:border-emerald-600'
                        : isDrop
                          ? 'border-amber-400 bg-amber-50/90 dark:bg-amber-950/40 dark:border-amber-600'
                          : inSegment
                            ? 'border-teal-200 bg-white dark:bg-[#0e292d] dark:border-teal-700/70'
                            : 'border-slate-200/80 bg-slate-50/70 opacity-75 dark:bg-[#08191c] dark:border-teal-900/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm sm:text-base text-rail-900 dark:text-white">
                            {stop.name}
                          </span>
                          <span className="font-mono text-xs font-bold text-teal-800 bg-teal-100/80 dark:bg-teal-900/60 dark:text-teal-200 px-2 py-0.5 rounded">
                            {stop.code}
                          </span>
                          {isBoard && (
                            <span className="text-[10px] font-extrabold uppercase tracking-wider bg-emerald-600 text-white px-2 py-0.5 rounded-full">
                              Board Here
                            </span>
                          )}
                          {isDrop && (
                            <span className="text-[10px] font-extrabold uppercase tracking-wider bg-amber-500 text-rail-950 px-2 py-0.5 rounded-full">
                              Drop Here
                            </span>
                          )}
                          {!isBoard && isOrigin && (
                            <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
                              Origin
                            </span>
                          )}
                          {!isDrop && isDest && (
                            <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
                              Terminus
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-teal-200/70">
                          <span>Day {stop.day}</span>
                          <span>•</span>
                          <span className="font-mono">{stop.distanceKm} km</span>
                          <span>•</span>
                          <span className="font-mono font-bold text-teal-700 dark:text-amber-300">
                            Platform {isBoard ? (train.boardingPlatform || stop.platform || 1) : (stop.platform || 1)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 sm:gap-6 font-mono text-xs sm:text-sm shrink-0">
                        <div className="text-right">
                          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-sans font-semibold">
                            Arrival
                          </div>
                          <div className="font-bold text-slate-800 dark:text-white">{stop.arrival}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-sans font-semibold">
                            Departure
                          </div>
                          <div className="font-bold text-teal-700 dark:text-emerald-300">{stop.departure}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Sticky Footer with Clear Close Button */}
        <div className="px-5 sm:px-8 py-4 border-t border-slate-200 dark:border-teal-800/70 bg-slate-50 dark:bg-[#081b1e] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500 dark:text-teal-200/70">
            Press <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700">Esc</kbd> or click Close to return.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-xl bg-rail-900 hover:bg-rail-800 text-white px-6 py-2.5 text-sm font-bold transition shadow"
          >
            <X className="h-4 w-4" />
            Close Timetable
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
