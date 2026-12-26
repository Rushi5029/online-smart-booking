import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Ticket, Unlock, Loader2, Trash2, ArrowRight } from 'lucide-react';
import api from '../api/client';
import TicketReceipt from '../components/TicketReceipt';
import LockTimer from '../components/LockTimer';

export default function MyBookingsPage() {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [locks, setLocks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [bRes, lRes] = await Promise.all([
        api.get('/bookings/my'),
        api.get('/seats/my-locks'),
      ]);
      setBookings(bRes.data.bookings || []);
      setLocks(lRes.data.locks || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCancelBooking = async (bookingId) => {
    if (!window.confirm('Cancel this confirmed ticket and release the seat(s) to other passengers?')) return;
    setBusyId(bookingId);
    try {
      const { data } = await api.post(`/bookings/${bookingId}/cancel`);
      setMessage(data.message);
      await loadData();
      if (selectedTicket?._id === bookingId) setSelectedTicket(data.booking);
    } catch (err) {
      setMessage(err.response?.data?.message || 'Unable to cancel booking.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReleaseLock = async (lock) => {
    try {
      const { data } = await api.post('/seats/release', {
        trainNumber: lock.trainNumber,
        journeyDate: lock.journeyDate,
        coach: lock.coach,
      });
      setMessage(data.message);
      loadData();
    } catch (err) {
      setMessage(err.response?.data?.message || 'Unable to release lock.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-rail-900">My Bookings & Seat Holds</h1>
          <p className="text-sm text-slate-500">View confirmed e-tickets, manage 10-minute active seat locks, or cancel bookings.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="rounded-xl bg-rail-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-rail-800"
        >
          Book New Ticket
        </button>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          {message}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-rail-700 mx-auto" />
        </div>
      ) : (
        <>
          {/* Active 10-minute Locks */}
          {locks.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-saffron-700">
                Active 10-Minute Seat Holds ({locks.length})
              </h2>
              {locks.map((l) => (
                <div
                  key={`${l.trainNumber}-${l.journeyDate}-${l.coach}`}
                  className="rounded-2xl border border-saffron-300 bg-saffron-50/70 p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="flex flex-wrap items-center gap-4">
                    <LockTimer expiresAt={l.lockExpiresAt} label="Expires in" onExpire={loadData} />
                    <div>
                      <div className="font-bold text-rail-900">
                        Train #{l.trainNumber} • Coach {l.coach} ({l.classCode})
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        Date: {l.journeyDate} • Seats:{' '}
                        <strong className="font-mono">{l.seats.map((s) => s.seatLabel).join(', ')}</strong>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleReleaseLock(l)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-red-50 hover:text-red-700"
                    >
                      <Unlock className="h-3.5 w-3.5" /> Release
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/train/${l.trainNumber}/seats?date=${l.journeyDate}&coach=${l.coach}&class=${l.classCode}`)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rail-900 px-4 py-2 text-xs font-bold text-white hover:bg-rail-800"
                    >
                      Continue <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Selected E-Ticket Preview */}
          {selectedTicket && (
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">E-Ticket Preview</span>
                <button
                  type="button"
                  onClick={() => setSelectedTicket(null)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  Close preview
                </button>
              </div>
              <TicketReceipt booking={selectedTicket} />
            </div>
          )}

          {/* Confirmed & Cancelled Tickets */}
          <section className="space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
              Ticket History ({bookings.filter((b) => b.status !== 'pending_otp').length})
            </h2>

            {bookings.filter((b) => b.status !== 'pending_otp').length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
                <Ticket className="h-10 w-10 text-slate-300 mx-auto mb-3" />
                <div className="text-base font-bold text-slate-700">No booked tickets yet</div>
                <p className="text-sm text-slate-500 mt-1">Your confirmed Online Smart Booking tickets will appear here.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {bookings
                  .filter((b) => b.status !== 'pending_otp')
                  .map((b) => (
                    <div
                      key={b._id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card flex flex-wrap items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="font-mono text-xs font-bold bg-rail-900 text-white px-2 py-0.5 rounded">
                            PNR {b.pnr}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                              b.status === 'confirmed'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {b.status.toUpperCase()}
                          </span>
                        </div>
                        <div className="text-base font-bold text-rail-900">
                          #{b.trainNumber} {b.trainName}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {b.fromStation.code} → {b.toStation.code} • {b.journeyDate} • Coach {b.coach} ({b.classCode}) • Seats:{' '}
                          <strong className="font-mono">
                            {b.passengers.map((p) => p.seatLabel).join(', ')}
                          </strong>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right mr-2">
                          <div className="text-[11px] text-slate-400">Paid</div>
                          <div className="font-mono text-lg font-extrabold text-rail-900">
                            ₹{Number(b.totalFare).toLocaleString('en-IN')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedTicket(b)}
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-rail-900 hover:bg-rail-50"
                        >
                          View Ticket
                        </button>
                        {b.status === 'confirmed' && (
                          <button
                            type="button"
                            disabled={busyId === b._id}
                            onClick={() => handleCancelBooking(b._id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
