import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, TrainFront, Printer, XCircle, ArrowRight, Copy, Check } from 'lucide-react';

export default function TicketReceipt({ booking, onPrint, showPrint = true }) {
  const [copied, setCopied] = useState(false);
  if (!booking) return null;
  const isCancelled = booking.status === 'cancelled';

  const qrPayload = JSON.stringify({
    app: 'Online Smart Booking',
    pnr: booking.pnr,
    train: `${booking.trainNumber} ${booking.trainName}`,
    date: booking.journeyDate,
    route: `${booking.fromStation.code}->${booking.toStation.code}`,
    coach: booking.coach,
    seats: booking.passengers.map((p) => p.seatLabel).join(','),
    status: booking.status.toUpperCase(),
  });

  const handleCopyPnr = async () => {
    try {
      await navigator.clipboard.writeText(booking.pnr);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback ignored
    }
  };

  return (
    <div
      id="printable-ticket"
      className="rounded-2xl border border-slate-200 bg-white shadow-elevated overflow-hidden"
    >
      {/* Ticket Header */}
      <div
        className={`px-6 py-5 text-white flex flex-wrap items-center justify-between gap-4 ${
          isCancelled
            ? 'bg-gradient-to-r from-slate-700 to-slate-800'
            : 'bg-gradient-to-r from-rail-900 via-rail-800 to-emerald-700'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-white/15 flex items-center justify-center">
            <TrainFront className="h-6 w-6 text-amber-300" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-200">
              Online Smart Booking — E-Ticket Slip
            </div>
            <div className="text-xl font-extrabold">
              #{booking.trainNumber} — {booking.trainName}
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-wider text-white/75">PNR Number</div>
          <div className="flex items-center justify-end gap-2">
            <span className="font-mono text-2xl font-bold tracking-wider">{booking.pnr}</span>
            <button
              type="button"
              onClick={handleCopyPnr}
              title="Copy PNR"
              className="rounded-lg bg-white/15 hover:bg-white/25 p-1.5 transition print:hidden"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold">
            {isCancelled ? (
              <>
                <XCircle className="h-3.5 w-3.5 text-red-300" /> Cancelled
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> Confirmed
              </>
            )}
          </div>
        </div>
      </div>

      {/* Journey Strip + Real QR Code */}
      <div className="p-6 border-b border-dashed border-slate-200 bg-slate-50/70">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          <div className="md:col-span-9 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Boarding</div>
              <div className="font-mono text-2xl font-bold text-rail-900">{booking.fromStation.departure}</div>
              <div className="text-sm font-bold text-slate-800">{booking.fromStation.name}</div>
              <div className="font-mono text-xs text-slate-500">{booking.fromStation.code}</div>
            </div>
            <div className="flex flex-col items-center text-center">
              <span className="rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-semibold text-rail-900 shadow-sm">
                {booking.journeyDate}
              </span>
              <div className="my-2 flex items-center gap-2 w-full max-w-[180px]">
                <span className="h-2 w-2 rounded-full bg-rail-800" />
                <div className="h-[2px] flex-1 bg-teal-400" />
                <ArrowRight className="h-4 w-4 text-emerald-600 -ml-1" />
              </div>
              <span className="text-xs font-semibold text-slate-500">
                {booking.classLabel} ({booking.classCode}) • Coach {booking.coach}
                {booking.platform ? ` • PF ${booking.platform}` : ''}
                {booking.quota && booking.quota !== 'General' ? ` • ${booking.quota}` : ''}
              </span>
            </div>
            <div className="sm:text-right">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Destination</div>
              <div className="font-mono text-2xl font-bold text-rail-900">{booking.toStation.arrival}</div>
              <div className="text-sm font-bold text-slate-800">{booking.toStation.name}</div>
              <div className="font-mono text-xs text-slate-500">{booking.toStation.code}</div>
            </div>
          </div>

          <div className="md:col-span-3 flex flex-col items-center md:items-end">
            <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
              <QRCodeSVG value={qrPayload} size={86} level="M" includeMargin={false} />
            </div>
            <span className="mt-1 text-[10px] font-mono font-semibold text-slate-400 uppercase tracking-wider">
              Scan E-Ticket
            </span>
          </div>
        </div>
      </div>

      {/* Passenger Manifest */}
      <div className="p-6">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
          Passenger Details
        </h4>
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left">#</th>
                <th className="px-4 py-2.5 text-left">Passenger Name</th>
                <th className="px-4 py-2.5 text-left">Age / Gender</th>
                <th className="px-4 py-2.5 text-left">Seat / Berth</th>
                <th className="px-4 py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {booking.passengers.map((p, idx) => (
                <tr key={idx}>
                  <td className="px-4 py-3 font-mono text-slate-500">{idx + 1}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{p.name}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {p.age} / {p.gender}
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-rail-900">
                    {p.seatLabel} <span className="text-xs font-sans font-medium text-slate-500">({p.berthType})</span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        isCancelled ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {isCancelled ? 'CANCELLED' : 'CNF'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Payment Summary */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-slate-50 border border-slate-200 px-5 py-4">
          <div className="text-xs text-slate-600 space-y-1">
            <div>
              Email: <strong className="text-slate-800">{booking.userEmail}</strong>
            </div>
            <div>
              Payment: <strong className="text-slate-800">{booking.paymentMethod}</strong>{' '}
              <span className="font-mono text-slate-500">({booking.paymentRef})</span>
            </div>
          </div>
          <div className="flex items-center gap-5">
            <div className="text-right">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Total Paid</div>
              <div className="font-mono text-2xl font-extrabold text-emerald-700">
                ₹{Number(booking.totalFare || 0).toLocaleString('en-IN')}
              </div>
            </div>
            {showPrint && (
              <button
                type="button"
                onClick={onPrint || (() => window.print())}
                className="inline-flex items-center gap-2 rounded-xl bg-rail-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-rail-800 transition print:hidden"
              >
                <Printer className="h-4 w-4" /> Print / PDF
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
