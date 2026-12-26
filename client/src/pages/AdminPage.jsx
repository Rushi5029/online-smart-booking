import { useEffect, useState, useCallback } from 'react';
import {
  Shield,
  IndianRupee,
  Ticket,
  Lock,
  TrainFront,
  Unlock,
  Plus,
  Trash2,
  RefreshCw,
  Loader2,
  Users,
} from 'lucide-react';
import api from '../api/client';
import LockTimer from '../components/LockTimer';

export default function AdminPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [tab, setTab] = useState('locks'); // 'locks' | 'alerts' | 'bookings' | 'trains'
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [trainSearch, setTrainSearch] = useState('');
  const [statusForm, setStatusForm] = useState({
    trainNumber: '12951',
    delayMinutes: '0',
    platformOverride: '',
    liveStatus: 'On Time',
    statusNote: '',
  });

  const [form, setForm] = useState({
    trainNumber: '',
    name: '',
    type: 'Superfast',
    sourceCode: '',
    sourceName: '',
    destCode: '',
    destName: '',
    departureTime: '08:00',
    arrivalTime: '16:30',
    duration: '8h 30m',
    distanceKm: '580',
    classCode: '3A',
    coachCode: 'B1',
    fare: '1250',
  });

  const loadOverview = useCallback(async (qOverride) => {
    setLoading(true);
    try {
      const q = qOverride !== undefined ? qOverride : trainSearch;
      const res = await api.get('/admin/overview', { params: q ? { trainQ: q } : {} });
      setData(res.data);
      setErrMsg('');
    } catch (err) {
      setErrMsg(err.response?.data?.message || 'Unable to load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [trainSearch]);

  useEffect(() => {
    loadOverview();
    const id = setInterval(loadOverview, 15000);
    return () => clearInterval(id);
  }, [loadOverview]);

  const handleForceRelease = async (lock, releaseAll = false) => {
    try {
      const res = await api.post(
        '/admin/locks/force-release',
        releaseAll
          ? { releaseAll: true }
          : {
              trainNumber: lock.trainNumber,
              journeyDate: lock.journeyDate,
              coach: lock.coach,
              seatNumber: lock.seatNumber,
            }
      );
      setMsg(res.data.message);
      loadOverview();
    } catch (err) {
      setErrMsg(err.response?.data?.message || 'Failed to release lock.');
    }
  };

  const handleAddTrain = async (e) => {
    e.preventDefault();
    setErrMsg('');
    setMsg('');
    try {
      const res = await api.post('/admin/trains', form);
      setMsg(res.data.message);
      setShowAdd(false);
      setForm({
        trainNumber: '',
        name: '',
        type: 'Superfast',
        sourceCode: '',
        sourceName: '',
        destCode: '',
        destName: '',
        departureTime: '08:00',
        arrivalTime: '16:30',
        duration: '8h 30m',
        distanceKm: '580',
        classCode: '3A',
        coachCode: 'B1',
        fare: '1250',
      });
      loadOverview();
    } catch (err) {
      setErrMsg(err.response?.data?.message || 'Failed to add train.');
    }
  };

  const handleBroadcastStatus = async (e) => {
    e.preventDefault();
    setErrMsg('');
    setMsg('');
    try {
      const res = await api.patch(`/admin/trains/${statusForm.trainNumber}/status`, {
        delayMinutes: Number(statusForm.delayMinutes) || 0,
        platformOverride: statusForm.platformOverride === '' ? null : Number(statusForm.platformOverride),
        liveStatus: statusForm.liveStatus,
        statusNote: statusForm.statusNote,
      });
      setMsg(res.data.message);
      loadOverview();
    } catch (err) {
      setErrMsg(err.response?.data?.message || 'Failed to broadcast live train status.');
    }
  };

  const handleBulkImport = async (e) => {
    e.preventDefault();
    setErrMsg('');
    setMsg('');
    try {
      const parsed = JSON.parse(importJson);
      const trainsArr = Array.isArray(parsed) ? parsed : parsed.trains;
      const res = await api.post('/admin/trains/import', { trains: trainsArr });
      setMsg(res.data.message);
      setImportJson('');
      setShowImport(false);
      loadOverview();
    } catch (err) {
      setErrMsg(err.response?.data?.message || `Invalid JSON: ${err.message}`);
    }
  };

  const handleFileImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImportJson(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleDeleteTrain = async (trainNumber) => {
    if (!window.confirm(`Delete train #${trainNumber}?`)) return;
    try {
      const res = await api.delete(`/admin/trains/${trainNumber}`);
      setMsg(res.data.message);
      loadOverview();
    } catch (err) {
      setErrMsg(err.response?.data?.message || 'Failed to delete train.');
    }
  };

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-rail-700 mx-auto" />
        <p className="mt-3 text-sm text-slate-500">Loading Admin Console…</p>
      </div>
    );
  }

  const stats = data?.stats || {};

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-rail-900 to-teal-700 text-white flex items-center justify-center shadow">
            <Shield className="h-5 w-5 text-amber-300" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-rail-900">Admin Console</h1>
            <p className="text-xs text-slate-500">Monitor live locked seats, manage trains, and track revenue.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-sm"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Live Data
        </button>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {errMsg}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <IndianRupee className="h-4 w-4 text-emerald-600" /> Revenue
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-rail-900">
            ₹{Number(stats.totalRevenue || 0).toLocaleString('en-IN')}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <Ticket className="h-4 w-4 text-teal-600" /> Confirmed
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-emerald-700">
            {stats.confirmedCount ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-card">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-800 uppercase">
            <Lock className="h-4 w-4 text-amber-600" /> Live Locks
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-amber-900">
            {stats.activeLockCount ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <TrainFront className="h-4 w-4 text-cyan-600" /> Trains
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-rail-900">
            {stats.trainCount ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <Users className="h-4 w-4 text-indigo-600" /> Users
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-rail-900">
            {stats.userCount ?? 0}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'locks', label: `Live Locked Seats (${data?.activeLocks?.length || 0})` },
          { id: 'alerts', label: 'Broadcast Delays & Platforms' },
          { id: 'bookings', label: `Recent Bookings (${data?.recentBookings?.length || 0})` },
          { id: 'trains', label: `Manage Trains (${Number(stats.trainCount || 0).toLocaleString('en-IN')})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-4 py-2.5 text-xs font-bold transition ${
              tab === t.id
                ? 'bg-rail-900 text-white shadow'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Live Locks Tab */}
      {tab === 'locks' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-base font-extrabold text-rail-900">Currently Locked Seats</h2>
            {data?.activeLocks?.length > 0 && (
              <button
                type="button"
                onClick={() => handleForceRelease(null, true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700"
              >
                <Unlock className="h-3.5 w-3.5" /> Force-Release All Locks
              </button>
            )}
          </div>

          {!data?.activeLocks?.length ? (
            <p className="py-10 text-center text-sm text-slate-500">No seats are currently locked.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Train</th>
                    <th className="px-4 py-2.5 text-left">Seat</th>
                    <th className="px-4 py-2.5 text-left">Date</th>
                    <th className="px-4 py-2.5 text-left">Held By</th>
                    <th className="px-4 py-2.5 text-left">Time Left</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.activeLocks.map((l) => (
                    <tr key={l._id}>
                      <td className="px-4 py-3 font-mono font-bold text-rail-900">#{l.trainNumber}</td>
                      <td className="px-4 py-3 font-mono font-semibold">{l.seatLabel} ({l.classCode})</td>
                      <td className="px-4 py-3 text-slate-600">{l.journeyDate}</td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{l.lockedByName}</td>
                      <td className="px-4 py-3">
                        <LockTimer expiresAt={l.lockExpiresAt} size="compact" onExpire={loadOverview} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleForceRelease(l)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                        >
                          <Unlock className="h-3 w-3" /> Force Release
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Broadcast Delays & Platform Changes Tab */}
      {tab === 'alerts' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card space-y-5">
          <div>
            <h2 className="text-base font-extrabold text-rail-900">Broadcast Live Delay / Platform Change</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Updates immediately appear on every passenger’s Top Upcoming Alert Banner, Right Departure Board, and Train Cards via Socket.IO.
            </p>
          </div>
          <form onSubmit={handleBroadcastStatus} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Train Number (any of {Number(stats.trainCount || 0).toLocaleString('en-IN')})</label>
              <input
                type="text"
                required
                value={statusForm.trainNumber}
                onChange={(e) => setStatusForm((p) => ({ ...p, trainNumber: e.target.value.trim() }))}
                placeholder="e.g. 12951 or 22435"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Delay (minutes)</label>
              <input
                type="number"
                min={0}
                max={600}
                value={statusForm.delayMinutes}
                onChange={(e) => setStatusForm((p) => ({ ...p, delayMinutes: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">New Platform # (optional)</label>
              <input
                type="number"
                min={1}
                max={24}
                placeholder="Keep default"
                value={statusForm.platformOverride}
                onChange={(e) => setStatusForm((p) => ({ ...p, platformOverride: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Status</label>
              <select
                value={statusForm.liveStatus}
                onChange={(e) => setStatusForm((p) => ({ ...p, liveStatus: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="On Time">On Time</option>
                <option value="Delayed">Delayed</option>
                <option value="Platform Changed">Platform Changed</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Announcement Note (shown to users)</label>
              <input
                type="text"
                placeholder="e.g., Delayed due to dense fog; shifted to Platform 5"
                value={statusForm.statusNote}
                onChange={(e) => setStatusForm((p) => ({ ...p, statusNote: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-5 py-2.5 text-sm font-bold text-rail-950 shadow hover:from-amber-400 hover:to-amber-500 transition"
              >
                Broadcast Live Update
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bookings Tab */}
      {tab === 'bookings' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card overflow-x-auto">
          <h2 className="text-base font-extrabold text-rail-900 mb-4">Recent Bookings</h2>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left">PNR</th>
                <th className="px-4 py-2.5 text-left">Train</th>
                <th className="px-4 py-2.5 text-left">Route / Date</th>
                <th className="px-4 py-2.5 text-left">Seats</th>
                <th className="px-4 py-2.5 text-left">Email</th>
                <th className="px-4 py-2.5 text-right">Fare</th>
                <th className="px-4 py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.recentBookings || []).map((b) => (
                <tr key={b._id}>
                  <td className="px-4 py-3 font-mono font-bold text-rail-900">{b.pnr}</td>
                  <td className="px-4 py-3 font-semibold">#{b.trainNumber}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {b.route} • {b.journeyDate}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{b.seats}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{b.userEmail}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold">
                    ₹{Number(b.totalFare || 0).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        b.status === 'confirmed'
                          ? 'bg-emerald-100 text-emerald-700'
                          : b.status === 'cancelled'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {b.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Manage Trains Tab */}
      {tab === 'trains' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-rail-900">
                Train Directory ({Number(stats.trainCount || 0).toLocaleString('en-IN')} total)
              </h2>
              <p className="text-xs text-slate-500">
                Showing {data?.trains?.length || 0} of {Number(data?.totalTrainsMatched ?? stats.trainCount ?? 0).toLocaleString('en-IN')} matched trains
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={trainSearch}
                onChange={(e) => setTrainSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadOverview(trainSearch)}
                placeholder="Search number/name/code…"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-teal-600"
              />
              <button
                type="button"
                onClick={() => loadOverview(trainSearch)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Find
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowImport((v) => !v);
                  setShowAdd(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-4 py-2 text-xs font-bold text-teal-800 hover:bg-teal-100"
              >
                {showImport ? 'Close Import' : 'Bulk Import JSON'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAdd((v) => !v);
                  setShowImport(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700"
              >
                <Plus className="h-4 w-4" /> {showAdd ? 'Cancel' : 'Add New Train'}
              </button>
            </div>
          </div>

          {showImport && (
            <form onSubmit={handleBulkImport} className="rounded-2xl border border-cyan-200 bg-cyan-50/50 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-rail-900">Bulk Import Trains (JSON Array, up to 500 at once)</h3>
                  <p className="text-xs text-slate-600">Upload a <code>.json</code> file or paste an array of train objects with <code>trainNumber</code>, <code>name</code>, <code>stops</code>, and <code>classes</code>.</p>
                </div>
                <input type="file" accept=".json,application/json" onChange={handleFileImport} className="text-xs" />
              </div>
              <textarea
                rows={7}
                required
                value={importJson}
                onChange={(e) => setImportJson(e.target.value)}
                placeholder='[{"trainNumber":"22226","name":"Solapur - Mumbai CSMT Vande Bharat","type":"Vande Bharat","duration":"6h 35m","distanceKm":455,"stops":[{"code":"SUR","name":"Solapur","city":"Solapur","arrival":"START","departure":"06:05","day":1,"platform":1,"distanceKm":0},{"code":"CSMT","name":"Mumbai CSMT","city":"Mumbai","arrival":"12:35","departure":"END","day":1,"platform":10,"distanceKm":455}],"classes":[{"code":"CC","label":"AC Chair Car","fare":1180,"coaches":["C1","C2"],"seatsPerCoach":25}]}]'
                className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs outline-none focus:border-teal-600"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="rounded-xl bg-rail-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-rail-800"
                >
                  Import Trains Now
                </button>
              </div>
            </form>
          )}

          {showAdd && (
            <form onSubmit={handleAddTrain} className="rounded-2xl border border-teal-200 bg-teal-50/50 p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { key: 'trainNumber', label: 'Train Number', ph: '22999' },
                { key: 'name', label: 'Train Name', ph: 'Deccan Smart Express' },
                { key: 'sourceCode', label: 'From Code', ph: 'PUNE' },
                { key: 'sourceName', label: 'From Station Name', ph: 'Pune Jn' },
                { key: 'destCode', label: 'To Code', ph: 'CSMT' },
                { key: 'destName', label: 'To Station Name', ph: 'Mumbai CSMT' },
                { key: 'departureTime', label: 'Departure (HH:MM)', ph: '07:15' },
                { key: 'arrivalTime', label: 'Arrival (HH:MM)', ph: '10:30' },
                { key: 'duration', label: 'Duration', ph: '3h 15m' },
                { key: 'distanceKm', label: 'Distance (km)', ph: '192' },
                { key: 'coachCode', label: 'Coach Code', ph: 'C1' },
                { key: 'fare', label: 'Fare (INR)', ph: '680' },
              ].map((f) => (
                <div key={f.key}>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    {f.label}
                  </label>
                  <input
                    required
                    value={form[f.key]}
                    onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}
                    placeholder={f.ph}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>
              ))}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">Class</label>
                <select
                  value={form.classCode}
                  onChange={(e) => setForm((p) => ({ ...p, classCode: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="CC">CC — Chair Car</option>
                  <option value="SL">SL — Sleeper</option>
                  <option value="3A">3A — AC 3 Tier</option>
                  <option value="2A">2A — AC 2 Tier</option>
                  <option value="1A">1A — AC First</option>
                </select>
              </div>
              <div className="sm:col-span-2 flex items-end justify-end">
                <button
                  type="submit"
                  className="rounded-xl bg-rail-900 px-6 py-2.5 text-xs font-bold text-white hover:bg-rail-800"
                >
                  Save Train to Schedule
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-left">Number</th>
                  <th className="px-4 py-2.5 text-left">Name</th>
                  <th className="px-4 py-2.5 text-left">Route</th>
                  <th className="px-4 py-2.5 text-left">Timings</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.trains || []).map((tr) => (
                  <tr key={tr.trainNumber}>
                    <td className="px-4 py-3 font-mono font-bold text-rail-900">#{tr.trainNumber}</td>
                    <td className="px-4 py-3 font-semibold">{tr.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {tr.source?.code} → {tr.destination?.code}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {tr.departureTime} → {tr.arrivalTime}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteTrain(tr.trainNumber)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
