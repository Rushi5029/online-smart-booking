import { NavLink, useNavigate } from 'react-router-dom';
import { TrainFront, Ticket, Search, LogOut, Mail, Compass, Shield, Sun, Moon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { dark, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navClass = ({ isActive }) =>
    `inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all ${
      isActive
        ? 'bg-white/15 text-white shadow-inner'
        : 'text-rail-100 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-teal-900/60 bg-[#072122] text-white shadow-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <NavLink to="/" className="flex items-center gap-3 group">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 via-teal-400 to-cyan-500 text-[#052422] shadow-md transition-transform group-hover:scale-105">
            <TrainFront className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5 text-lg font-extrabold tracking-tight">
              <span>Online Smart Booking</span>
            </div>
            <div className="text-[11px] font-medium text-emerald-200/80 hidden sm:block">
              Real-Time Rail Reservations
            </div>
          </div>
        </NavLink>

        <nav className="hidden md:flex items-center gap-1">
          <NavLink to="/" end className={navClass}>
            <Compass className="h-4 w-4" />
            Book Journey
          </NavLink>
          <NavLink to="/bookings" className={navClass}>
            <Ticket className="h-4 w-4" />
            My Bookings
          </NavLink>
          <NavLink to="/pnr" className={navClass}>
            <Search className="h-4 w-4" />
            PNR Status
          </NavLink>
          {user?.role === 'admin' && (
            <NavLink to="/admin" className={navClass}>
              <Shield className="h-4 w-4 text-amber-300" />
              Admin
            </NavLink>
          )}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={toggleTheme}
            title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="rounded-lg border border-white/15 bg-white/10 p-2 text-amber-200 hover:bg-white/20 transition"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          {user && (
            <div className="hidden sm:flex flex-col items-end leading-tight">
              <span className="text-sm font-semibold text-white">{user.name}</span>
              <span className="flex items-center gap-1 text-[11px] text-rail-200">
                <Mail className="h-3 w-3 text-saffron-300" />
                {user.email}
              </span>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-red-500/90 hover:border-red-400"
            title="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </div>

      {/* Mobile nav strip */}
      <div className="flex md:hidden items-center justify-around border-t border-white/10 px-2 py-1.5 bg-rail-950/60">
        <NavLink to="/" end className={({ isActive }) => `flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${isActive ? 'text-saffron-300 bg-white/10' : 'text-rail-200'}`}>
          <Compass className="h-3.5 w-3.5" /> Book
        </NavLink>
        <NavLink to="/bookings" className={({ isActive }) => `flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${isActive ? 'text-saffron-300 bg-white/10' : 'text-rail-200'}`}>
          <Ticket className="h-3.5 w-3.5" /> Bookings
        </NavLink>
        <NavLink to="/pnr" className={({ isActive }) => `flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${isActive ? 'text-amber-300 bg-white/10' : 'text-rail-200'}`}>
          <Search className="h-3.5 w-3.5" /> PNR
        </NavLink>
        {user?.role === 'admin' && (
          <NavLink to="/admin" className={({ isActive }) => `flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${isActive ? 'text-amber-300 bg-white/10' : 'text-rail-200'}`}>
            <Shield className="h-3.5 w-3.5" /> Admin
          </NavLink>
        )}
      </div>
    </header>
  );
}
