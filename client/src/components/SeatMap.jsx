import { Lock, CheckCircle2, UserCheck, BellRing } from 'lucide-react';
import { formatMmSs } from './LockTimer';

const berthNames = {
  LB: 'Lower',
  MB: 'Middle',
  UB: 'Upper',
  SL: 'Side L',
  SU: 'Side U',
  WS: 'Window',
  MS: 'Middle',
  AS: 'Aisle',
};

export default function SeatMap({
  seats,
  classCode,
  selectedSeats,
  watchedSeats = [],
  onToggleSeat,
  onLockedSeatClick,
  tick,
}) {
  void tick;
  const now = Date.now();

  const renderSeat = (seat) => {
    if (!seat) return null;
    const isSelected = selectedSeats.includes(seat.seatNumber);
    const isWatched = watchedSeats.includes(seat.seatNumber);
    const liveRemainingSec =
      seat.status === 'locked' && seat.lockExpiresAt
        ? Math.max(0, Math.ceil((new Date(seat.lockExpiresAt).getTime() - now) / 1000))
        : 0;

    const isLockedByOther = seat.status === 'locked' && !seat.lockedByMe && liveRemainingSec > 0;
    const isLockedByMe = seat.status === 'locked' && seat.lockedByMe && liveRemainingSec > 0;
    const isBooked = seat.status === 'booked';

    let style =
      'border-emerald-300 bg-emerald-50 text-emerald-900 hover:border-emerald-500 hover:bg-emerald-100 cursor-pointer';
    let badge = berthNames[seat.berthType] || seat.berthType;

    if (isBooked) {
      style = 'border-slate-300 bg-slate-200/90 text-slate-500 cursor-not-allowed';
      badge = seat.bookedByMe ? 'Yours' : 'Booked';
    } else if (isLockedByOther) {
      style = isWatched
        ? 'border-purple-400 bg-purple-50 text-purple-800 ring-2 ring-purple-200 cursor-pointer'
        : 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer';
      badge = formatMmSs(liveRemainingSec);
    } else if (isLockedByMe) {
      style = 'border-saffron-500 bg-saffron-100 text-saffron-900 ring-2 ring-saffron-300 cursor-pointer';
      badge = formatMmSs(liveRemainingSec);
    } else if (isSelected) {
      style = 'border-rail-800 bg-rail-900 text-white ring-2 ring-teal-300 shadow-md cursor-pointer scale-[1.03]';
    }

    const handleClick = () => {
      if (isBooked) return;
      if (isLockedByOther) {
        onLockedSeatClick?.(seat, liveRemainingSec);
        return;
      }
      onToggleSeat(seat);
    };

    return (
      <button
        key={seat.seatNumber}
        type="button"
        onClick={handleClick}
        disabled={isBooked}
        title={
          isBooked
            ? `Seat ${seat.seatLabel} — Already Booked`
            : isLockedByOther
              ? `Seat ${seat.seatLabel} — Locked (${formatMmSs(liveRemainingSec)} left). Click to get notified when free!`
              : isLockedByMe
                ? `Seat ${seat.seatLabel} — Locked by you (${formatMmSs(liveRemainingSec)} left)`
                : `Seat ${seat.seatLabel} (${berthNames[seat.berthType] || seat.berthType}) — Available`
        }
        className={`relative flex flex-col items-center justify-center rounded-xl border-2 p-2 h-[68px] w-full transition-all duration-150 ${style}`}
      >
        {isWatched && isLockedByOther && (
          <span
            className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-purple-600 text-white flex items-center justify-center shadow"
            title="Alert active — we'll notify you when this seat frees up"
          >
            <BellRing className="h-3 w-3" />
          </span>
        )}
        <div className="flex items-center gap-1 font-mono text-sm font-bold leading-none">
          {isLockedByOther && <Lock className={`h-3 w-3 ${isWatched ? 'text-purple-600' : 'text-red-600'}`} />}
          {isLockedByMe && <UserCheck className="h-3 w-3 text-saffron-700" />}
          {isBooked && <CheckCircle2 className="h-3 w-3 text-slate-400" />}
          <span>{seat.seatNumber}</span>
        </div>
        <span
          className={`mt-1 text-[10px] font-semibold uppercase tracking-wide tabular-nums ${
            isLockedByOther
              ? isWatched
                ? 'font-mono text-purple-700'
                : 'font-mono text-red-600'
              : isLockedByMe
                ? 'font-mono text-saffron-700'
                : ''
          }`}
        >
          {badge}
        </span>
      </button>
    );
  };

  // Authentic Indian Railways Bay Grouping
  const isChair = classCode === 'CC' || classCode === 'EC';
  const is2A = classCode === '2A';
  const is1A = classCode === '1A';
  const baySize = isChair ? 5 : is1A ? 2 : is2A ? 6 : 8; // 3A/SL = 8-berth bays

  const bays = [];
  for (let i = 0; i < seats.length; i += baySize) {
    bays.push(seats.slice(i, i + baySize));
  }

  return (
    <div>
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3.5 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 mb-5 text-xs font-semibold text-slate-700">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border-2 border-emerald-400 bg-emerald-50" />
          Available
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border-2 border-rail-900 bg-rail-900" />
          Selected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border-2 border-saffron-500 bg-saffron-100" />
          Locked by You
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border-2 border-red-400 bg-red-50" />
          Occupied (Click for Alert)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border-2 border-purple-400 bg-purple-50" />
          Watching
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border-2 border-slate-300 bg-slate-200" />
          Booked
        </span>
      </div>

      {/* Coach Shell */}
      <div className="rounded-2xl border-2 border-slate-300 bg-white p-4 sm:p-5 shadow-inner">
        {/* Coach Front End */}
        <div className="flex items-center justify-between mb-4 pb-2.5 border-b-2 border-dashed border-slate-200 text-[10px] font-bold uppercase tracking-widest text-slate-400">
          <span className="rounded bg-slate-100 px-2 py-1">WC • Washroom</span>
          <span>
            {isChair ? '3+2 Chair Car Layout' : is1A ? '1A Coupe Cabins' : is2A ? '2A 6-Berth Bays' : '8-Berth Sleeper / 3A Bays'}
          </span>
          <span className="rounded bg-teal-50 text-teal-700 px-2 py-1">Door →</span>
        </div>

        {/* Chair Car (3+2) */}
        {isChair ? (
          <div className="space-y-2.5">
            {bays.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-6 grid grid-cols-3 gap-2">{row.slice(0, 3).map(renderSeat)}</div>
                <div className="col-span-2 flex justify-center text-[10px] font-mono text-slate-300">
                  R{idx + 1}
                </div>
                <div className="col-span-4 grid grid-cols-2 gap-2">{row.slice(3, 5).map(renderSeat)}</div>
              </div>
            ))}
          </div>
        ) : is1A ? (
          /* First AC Private Cabins */
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {bays.map((cabin, idx) => (
              <div key={idx} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Cabin {String.fromCharCode(65 + idx)}
                </div>
                <div className="grid grid-cols-2 gap-2">{cabin.map(renderSeat)}</div>
              </div>
            ))}
          </div>
        ) : (
          /* Authentic Indian Railways 8-berth (3A/SL) or 6-berth (2A) Compartment Bays */
          <div className="space-y-4">
            {bays.map((bay, idx) => {
              const isEight = baySize === 8;
              const topMain = isEight ? bay.slice(0, 3) : bay.slice(0, 2);
              const bottomMain = isEight ? bay.slice(3, 6) : bay.slice(2, 4);
              const sideLower = isEight ? bay[6] : bay[4];
              const sideUpper = isEight ? bay[7] : bay[5];

              return (
                <div key={idx} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    <span>Bay {idx + 1}</span>
                    <span>Aisle • Side Berths</span>
                  </div>
                  <div className="grid grid-cols-12 gap-2.5 items-stretch">
                    {/* Main Compartment: 2 facing rows */}
                    <div className="col-span-8 flex flex-col justify-between gap-2">
                      <div className={`grid gap-2 ${isEight ? 'grid-cols-3' : 'grid-cols-2'}`}>
                        {topMain.map(renderSeat)}
                      </div>
                      <div className="h-[1px] border-t border-dashed border-slate-200" />
                      <div className={`grid gap-2 ${isEight ? 'grid-cols-3' : 'grid-cols-2'}`}>
                        {bottomMain.map(renderSeat)}
                      </div>
                    </div>

                    {/* Aisle Strip */}
                    <div className="col-span-1 flex items-center justify-center">
                      <div className="h-full w-[2px] border-l-2 border-dashed border-slate-200" />
                    </div>

                    {/* Side Berths */}
                    <div className="col-span-3 flex flex-col justify-between gap-2">
                      {renderSeat(sideLower)}
                      <div className="h-[1px] border-t border-dashed border-slate-200" />
                      {renderSeat(sideUpper)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Coach Rear End */}
        <div className="mt-4 pt-2.5 border-t-2 border-dashed border-slate-200 flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-slate-400">
          <span className="rounded bg-teal-50 text-teal-700 px-2 py-1">← Door</span>
          <span>End of Coach</span>
          <span className="rounded bg-slate-100 px-2 py-1">Washroom • WC</span>
        </div>
      </div>
    </div>
  );
}
