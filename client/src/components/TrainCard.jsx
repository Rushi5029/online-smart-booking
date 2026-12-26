import { useState } from 'react';
import { Clock, UtensilsCrossed, ArrowRight, ChevronRight, Lock, Route, AlertTriangle } from 'lucide-react';
import RouteModal from './RouteModal';

const typeColors = {
  Rajdhani: 'bg-rose-50 text-rose-700 border-rose-200',
  Shatabdi: 'bg-sky-50 text-sky-700 border-sky-200',
  'Vande Bharat': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Duronto: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Garib Rath': 'bg-amber-50 text-amber-700 border-amber-200',
  Superfast: 'bg-slate-100 text-slate-700 border-slate-200',
  'Mail/Express': 'bg-slate-100 text-slate-700 border-slate-200',
};

export default function TrainCard({ train, journeyDate, quota = 'General', onBookClass }) {
  const [showRoute, setShowRoute] = useState(false);
  const from = train.segmentFrom || train.source;
  const to = train.segmentTo || train.destination;
  const dep = train.segmentDeparture || (from.departure && from.departure !== 'END' ? from.departure : train.departureTime);
  const arr = train.segmentArrival || (to.arrival && to.arrival !== 'START' ? to.arrival : train.arrivalTime);
  const displayDuration = train.segmentDuration || train.duration;
  const displayDayOffset = train.segmentDayOffset !== undefined ? train.segmentDayOffset : train.arrivalDayOffset;
  const distance = train.segmentDistanceKm || train.distanceKm;
  const isPartialSegment = from.code !== train.source?.code || to.code !== train.destination?.code;
  const boardingPlatform = train.boardingPlatform || train.platformOverride || from.platform || 1;
  const arrivalPlatform = train.arrivalPlatform || to.platform || 1;
  const delayMinutes = Number(train.delayMinutes) || 0;
  const isDelayed = delayMinutes > 0 || train.liveStatus === 'Delayed';
  const isPlatChanged = Boolean(train.platformOverride && train.platformOverride !== from.platform);

  return (
    <article className="rounded-2xl border border-slate-200/80 bg-white shadow-card hover:shadow-elevated transition-all duration-200 overflow-hidden animate-fade-up">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono text-sm font-bold text-white bg-rail-900 px-2.5 py-0.5 rounded-md">
            #{train.trainNumber}
          </span>
          <h3 className="text-base font-bold text-rail-900">{train.name}</h3>
          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${typeColors[train.type] || typeColors.Superfast}`}>
            {train.type}
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${
              isPlatChanged
                ? 'bg-rose-100 text-rose-700 border-rose-300'
                : 'bg-teal-50 text-teal-800 border-teal-200'
            }`}
          >
            Platform {boardingPlatform}
            {isPlatChanged ? ' (Changed)' : ''}
          </span>
          {isDelayed && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 text-amber-800 px-2.5 py-0.5 text-[11px] font-bold">
              <AlertTriangle className="h-3 w-3" /> Delayed +{delayMinutes}m
            </span>
          )}
          {train.liveStatus === 'Cancelled' && (
            <span className="rounded-full bg-red-600 text-white px-2.5 py-0.5 text-[11px] font-bold">
              CANCELLED
            </span>
          )}
          {train.pantryAvailable && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <UtensilsCrossed className="h-3 w-3" /> Pantry
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => {
            const active = train.runningDays?.includes(day);
            return (
              <span
                key={day}
                title={day}
                className={`h-5 w-5 rounded text-[9px] font-bold flex items-center justify-center ${
                  active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-300'
                }`}
              >
                {day[0]}
              </span>
            );
          })}
        </div>
      </div>

      {/* Journey Timeline */}
      <div className="px-5 py-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-[130px]">
            <div className="font-mono text-2xl font-bold text-rail-900 tabular-nums">{dep}</div>
            <div className="text-sm font-semibold text-slate-700">{from.name}</div>
            <div className="text-xs font-mono text-slate-500">
              {from.code} • <span className="font-semibold text-teal-700">PF {boardingPlatform}</span>
            </div>
          </div>

          <div className="flex-1 flex flex-col items-center px-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-rail-900 mb-1">
              <Clock className="h-3.5 w-3.5 text-teal-600" />
              {displayDuration} • {distance} km
            </div>
            <div className="w-full flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-rail-700 bg-white shrink-0" />
              <div className="h-[2px] flex-1 bg-gradient-to-r from-rail-700 via-teal-400 to-emerald-600 rounded-full" />
              <ArrowRight className="h-4 w-4 text-emerald-600 shrink-0 -ml-1" />
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-400">
              <button
                type="button"
                onClick={() => setShowRoute(true)}
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-900 hover:underline transition"
              >
                <Route className="h-3 w-3" />
                {train.stops?.length || 0} stops (View full route)
              </button>
              {isPartialSegment && (
                <span className="text-[10px] font-mono text-slate-400">
                  Full: {train.source?.code}→{train.destination?.code}
                </span>
              )}
            </div>
          </div>

          <div className="min-w-[130px] sm:text-right">
            <div className="font-mono text-2xl font-bold text-rail-900 tabular-nums">
              {arr}
              {displayDayOffset > 0 && (
                <span className="ml-1 text-xs font-semibold text-amber-600 align-top">
                  +{displayDayOffset}d
                </span>
              )}
            </div>
            <div className="text-sm font-semibold text-slate-700">{to.name}</div>
            <div className="text-xs font-mono text-slate-500">
              {to.code} • <span className="font-semibold text-teal-700">PF {arrivalPlatform}</span>
            </div>
          </div>
        </div>

        {train.statusNote && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900">
            Live Update: {train.statusNote}
          </div>
        )}

        {/* Classes / Availability Pills */}
        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {train.classes.map((cls) => {
            const avail = cls.availableSeats ?? cls.coaches.length * cls.seatsPerCoach;
            const locked = cls.lockedSeats ?? 0;
            const soldOut = avail === 0;
            return (
              <button
                key={cls.code}
                type="button"
                onClick={() => onBookClass(train, cls)}
                className={`group flex items-center justify-between rounded-xl border p-3 text-left transition-all ${
                  soldOut
                    ? 'border-red-200 bg-red-50/50 hover:border-red-300'
                    : 'border-slate-200 bg-slate-50/60 hover:border-saffron-400 hover:bg-saffron-50/60'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-rail-900 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                      {cls.code}
                    </span>
                    <span className="text-xs font-semibold text-slate-700">{cls.label}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs">
                    <span className={`font-bold ${soldOut ? 'text-red-600' : 'text-emerald-700'}`}>
                      {soldOut ? 'FULL' : `AVL ${avail}`}
                    </span>
                    {locked > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                        <Lock className="h-2.5 w-2.5" /> {locked} held
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-base font-bold text-rail-900">
                    ₹{(cls.fare + (quota === 'Tatkal' ? Math.round(Math.min(400, cls.fare * 0.25)) : 0)).toLocaleString('en-IN')}
                  </div>
                  <div className="mt-0.5 inline-flex items-center text-[11px] font-semibold text-teal-700 group-hover:translate-x-0.5 transition-transform">
                    {quota !== 'General' ? `${quota} • ` : ''}Select Seat <ChevronRight className="h-3.5 w-3.5" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
      {showRoute && (
        <RouteModal
          train={train}
          fromCode={from.code}
          toCode={to.code}
          onClose={() => setShowRoute(false)}
        />
      )}
    </article>
  );
}
