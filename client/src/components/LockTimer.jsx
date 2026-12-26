import { useEffect, useState } from 'react';
import { Clock, AlertTriangle } from 'lucide-react';

export const formatMmSs = (totalSeconds) => {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export default function LockTimer({ expiresAt, onExpire, size = 'md', label = 'Seat lock expires in' }) {
  const calcLeft = () => {
    if (!expiresAt) return 0;
    return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
  };

  const [secondsLeft, setSecondsLeft] = useState(calcLeft);

  useEffect(() => {
    setSecondsLeft(calcLeft());
    if (!expiresAt) return undefined;

    let fired = false;
    const id = setInterval(() => {
      const left = calcLeft();
      setSecondsLeft(left);
      if (left <= 0 && !fired) {
        fired = true;
        clearInterval(id);
        onExpire?.();
      }
    }, 1000);

    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiresAt]);

  const urgent = secondsLeft <= 120;
  const critical = secondsLeft <= 30;

  if (size === 'compact') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
          critical
            ? 'bg-red-100 text-red-700 animate-pulse'
            : urgent
              ? 'bg-amber-100 text-amber-800'
              : 'bg-saffron-100 text-saffron-700'
        }`}
      >
        <Clock className="h-3 w-3" />
        {formatMmSs(secondsLeft)}
      </span>
    );
  }

  return (
    <div
      className={`flex items-center gap-3 rounded-xl border px-4 py-2.5 transition-colors ${
        critical
          ? 'border-red-300 bg-red-50 text-red-800'
          : urgent
            ? 'border-amber-300 bg-amber-50 text-amber-900'
            : 'border-saffron-200 bg-saffron-50 text-rail-900'
      }`}
    >
      <div
        className={`flex h-9 w-9 items-center justify-center rounded-lg ${
          critical ? 'bg-red-600 text-white animate-pulse' : urgent ? 'bg-amber-500 text-white' : 'bg-saffron-500 text-white'
        }`}
      >
        {critical ? <AlertTriangle className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
      </div>
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider opacity-75">{label}</div>
        <div className="font-mono text-xl font-bold leading-tight tabular-nums">{formatMmSs(secondsLeft)}</div>
      </div>
    </div>
  );
}
