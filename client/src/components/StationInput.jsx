import { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, X, ChevronDown } from 'lucide-react';

export default function StationInput({
  stations = [],
  value,
  onChange,
  placeholder = 'Search city, station or code…',
  allowAll = true,
  allLabel = 'All Stations',
  variant = 'light', // 'light' | 'dark'
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef(null);

  const selectedStation = useMemo(
    () => stations.find((s) => s.code === value) || null,
    [stations, value]
  );

  // Sync display text when external value changes
  useEffect(() => {
    if (!open) {
      setQuery(selectedStation ? `${selectedStation.name} (${selectedStation.code})` : '');
    }
  }, [selectedStation, open]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || (selectedStation && q === `${selectedStation.name} (${selectedStation.code})`.toLowerCase())) {
      // Show top popular Indian hubs first when empty
      const hubs = ['NDLS', 'MMCT', 'CSMT', 'HWH', 'MAS', 'SBC', 'PUNE', 'ADI', 'SC', 'JP', 'BSB', 'LJN', 'PNBE', 'BPL', 'NGP', 'MAO', 'ERS', 'GHY'];
      const top = hubs.map((c) => stations.find((s) => s.code === c)).filter(Boolean);
      const rest = stations.filter((s) => !hubs.includes(s.code)).slice(0, 15);
      return [...top, ...rest];
    }
    const matches = stations.filter((s) => `${s.code} ${s.name} ${s.city}`.toLowerCase().includes(q));
    matches.sort((a, b) => {
      const ac = a.code.toLowerCase();
      const bc = b.code.toLowerCase();
      if (ac === q) return -1;
      if (bc === q) return 1;
      const ap = ac.startsWith(q) || a.name.toLowerCase().startsWith(q);
      const bp = bc.startsWith(q) || b.name.toLowerCase().startsWith(q);
      if (ap && !bp) return -1;
      if (!ap && bp) return 1;
      return a.name.localeCompare(b.name);
    });
    return matches.slice(0, 30);
  }, [stations, query, selectedStation]);

  const handlePick = (code) => {
    onChange(code);
    setOpen(false);
  };

  const isDark = variant === 'dark';

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative">
        <input
          type="text"
          value={open ? query : selectedStation ? `${selectedStation.name} (${selectedStation.code})` : ''}
          placeholder={allowAll ? allLabel : placeholder}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          className={`w-full rounded-xl border px-3.5 py-3 pr-14 text-sm font-semibold outline-none transition ${
            isDark
              ? 'border-white/15 bg-rail-950/85 text-white placeholder:text-rail-300 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20'
              : 'border-white/15 bg-white text-rail-900 placeholder:text-slate-400 focus:ring-2 focus:ring-amber-400'
          }`}
        />

        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {value && allowAll && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setQuery('');
                setOpen(false);
              }}
              title="Clear station"
              className={`rounded-full p-1 transition ${
                isDark ? 'text-rail-300 hover:bg-white/10 hover:text-white' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
              }`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <ChevronDown
            onClick={() => setOpen((o) => !o)}
            className={`h-4 w-4 cursor-pointer transition-transform ${open ? 'rotate-180' : ''} ${
              isDark ? 'text-rail-300' : 'text-slate-400'
            }`}
          />
        </div>
      </div>

      {open && (
        <div
          className={`absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-64 overflow-y-auto rounded-2xl border shadow-2xl ${
            isDark
              ? 'border-teal-800 bg-[#072123] text-white'
              : 'border-slate-200 bg-white text-slate-900'
          }`}
        >
          {allowAll && (
            <button
              type="button"
              onClick={() => handlePick('')}
              className={`w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-xs font-bold border-b transition ${
                isDark
                  ? 'border-white/10 text-amber-300 hover:bg-white/10'
                  : 'border-slate-100 text-teal-700 hover:bg-teal-50'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              {allLabel}
            </button>
          )}

          {filtered.length === 0 ? (
            <div className={`px-4 py-4 text-center text-xs ${isDark ? 'text-rail-300' : 'text-slate-400'}`}>
              No station matches “{query}”
            </div>
          ) : (
            filtered.map((s) => {
              const active = s.code === value;
              return (
                <button
                  key={s.code}
                  type="button"
                  onClick={() => handlePick(s.code)}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm transition ${
                    active
                      ? isDark
                        ? 'bg-teal-700/50 text-white'
                        : 'bg-teal-50 text-teal-900'
                      : isDark
                        ? 'hover:bg-white/10 text-teal-50'
                        : 'hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate text-xs sm:text-sm">{s.name}</div>
                    <div className={`text-[11px] truncate ${isDark ? 'text-teal-200/70' : 'text-slate-500'}`}>
                      {s.city}
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded shrink-0 ${
                      isDark
                        ? 'bg-amber-400/20 text-amber-300'
                        : 'bg-slate-100 text-teal-800'
                    }`}
                  >
                    {s.code}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
