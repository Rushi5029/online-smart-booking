import { useState } from 'react';
import { Search, Loader2 } from 'lucide-react';
import api from '../api/client';
import TicketReceipt from '../components/TicketReceipt';

export default function PnrStatusPage() {
  const [pnr, setPnr] = useState('');
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLookup = async (e) => {
    e.preventDefault();
    const cleaned = pnr.trim();
    if (!cleaned) return;
    setLoading(true);
    setError('');
    setBooking(null);
    try {
      const { data } = await api.get(`/bookings/pnr/${cleaned}`);
      setBooking(data.booking);
    } catch (err) {
      setError(err.response?.data?.message || 'PNR not found.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="rounded-3xl bg-gradient-to-br from-rail-900 to-rail-950 text-white p-8 shadow-elevated">
        <h1 className="text-2xl sm:text-3xl font-extrabold">Check PNR Status</h1>
        <p className="mt-1 text-sm text-rail-200">
          Enter your 10-digit Online Smart Booking PNR number to inspect booking status and seat allocation.
        </p>

        <form onSubmit={handleLookup} className="mt-6 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            maxLength={10}
            value={pnr}
            onChange={(e) => setPnr(e.target.value.replace(/\D/g, ''))}
            placeholder="Enter 10-digit PNR number"
            className="flex-1 rounded-xl border border-white/20 bg-white px-4 py-3.5 font-mono text-lg font-bold tracking-widest text-rail-900 outline-none focus:ring-2 focus:ring-saffron-400"
          />
          <button
            type="submit"
            disabled={loading || pnr.length < 6}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-saffron-500 px-7 py-3.5 text-sm font-bold text-white hover:bg-saffron-600 transition disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Get Status
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-semibold text-red-700">
          {error}
        </div>
      )}

      {booking && <TicketReceipt booking={booking} />}
    </div>
  );
}
