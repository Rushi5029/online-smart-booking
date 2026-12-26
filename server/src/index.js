import 'dotenv/config';
import http from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { connectDB, disconnectDB } from './config/db.js';
import { seedTrains } from './seed.js';
import authRoutes from './routes/auth.js';
import trainRoutes from './routes/trains.js';
import seatRoutes, { releaseUserLockedSeats } from './routes/seats.js';
import bookingRoutes from './routes/bookings.js';
import adminRoutes from './routes/admin.js';
import Booking from './models/Booking.js';
import { releaseExpiredLocks } from './utils/seatLock.js';
import { loadBaseCatalog, syncCatalogOverrides } from './utils/trainCatalog.js';

const app = express();
const server = http.createServer(app);

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes('*') || allowedOrigins.includes(origin) || origin.startsWith('http://localhost:')) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
};

const io = new Server(server, {
  cors: corsOptions,
});

app.set('io', io);

// Track active sockets per user for crash / network-drop auto-release (10s grace period)
const userSockets = new Map(); // userId -> Set(socketId)
const disconnectTimers = new Map(); // userId -> timeoutId

io.on('connection', (socket) => {
  socket.on('user:identify', ({ token }) => {
    if (!token) return;
    try {
      const secret = process.env.JWT_SECRET || 'ritc_dev_jwt_secret_key';
      const payload = jwt.verify(token, secret);
      const userId = String(payload.sub);
      socket.data.userId = userId;

      if (!userSockets.has(userId)) userSockets.set(userId, new Set());
      userSockets.get(userId).add(socket.id);

      // Cancel pending disconnect auto-release if user reconnected quickly (e.g. refresh)
      if (disconnectTimers.has(userId)) {
        clearTimeout(disconnectTimers.get(userId));
        disconnectTimers.delete(userId);
      }
    } catch {
      // ignore invalid socket auth tokens
    }
  });

  socket.on('coach:join', ({ trainNumber, journeyDate, coach }) => {
    if (!trainNumber || !journeyDate || !coach) return;
    const room = `${trainNumber}:${journeyDate}:${String(coach).toUpperCase()}`;
    socket.join(room);
  });

  socket.on('coach:leave', ({ trainNumber, journeyDate, coach }) => {
    if (!trainNumber || !journeyDate || !coach) return;
    const room = `${trainNumber}:${journeyDate}:${String(coach).toUpperCase()}`;
    socket.leave(room);
  });

  socket.on('disconnect', () => {
    const userId = socket.data.userId;
    if (!userId) return;
    const set = userSockets.get(userId);
    if (set) {
      set.delete(socket.id);
      if (set.size > 0) return; // user still has another active tab
      userSockets.delete(userId);
    }

    // 10-second grace window handles brief Wi-Fi blips while still releasing crashed/killed tabs
    const graceMs = Number(process.env.DISCONNECT_RELEASE_SECONDS || 10) * 1000;
    const timer = setTimeout(async () => {
      disconnectTimers.delete(userId);
      if (userSockets.has(userId) && userSockets.get(userId).size > 0) return;
      try {
        const released = await releaseUserLockedSeats(io, userId);
        if (released > 0) {
          console.log(`[DISCONNECT] Auto-released ${released} seat(s) for disconnected user ${userId}`);
        }
      } catch (err) {
        console.error('[DISCONNECT RELEASE]', err.message);
      }
    }, graceMs);
    disconnectTimers.set(userId, timer);
  });
});

// Security headers (Helmet)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  })
);
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(express.text({ type: 'text/plain', limit: '64kb' }));

// Rate limiters to prevent brute-force & OTP spam
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts. Please try again in a few minutes.' },
});

const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many OTP requests. Please wait a moment and try again.' },
});

// Health check for Render uptime & monitoring
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Online Smart Booking API',
    seatLockMinutes: Number(process.env.SEAT_LOCK_MINUTES) || 10,
    demoShortLockEnabled: process.env.NODE_ENV !== 'production',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/trains', trainRoutes);
app.use('/api/seats', seatRoutes);
app.use('/api/bookings/initiate', otpLimiter);
app.use('/api/bookings/verify-otp', otpLimiter);
app.use('/api/bookings/resend-otp', otpLimiter);
app.use('/api/bookings', bookingRoutes);
app.use('/api/admin', adminRoutes);

app.use((req, res) => {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, _next) => {
  console.error('[SERVER ERROR]', err);
  res.status(err.status || 500).json({ message: err.message || 'Internal server error' });
});

// Background sweeper: releases any expired 10-minute locks every 10s and notifies live viewers
const startLockSweeper = () => {
  setInterval(async () => {
    try {
      const expiredSeats = await releaseExpiredLocks();
      if (expiredSeats.length > 0) {
        const grouped = new Map();
        for (const s of expiredSeats) {
          const room = `${s.trainNumber}:${s.journeyDate}:${s.coach}`;
          if (!grouped.has(room)) grouped.set(room, { ...s, seatNumbers: [], seatLabels: [] });
          grouped.get(room).seatNumbers.push(s.seatNumber);
          grouped.get(room).seatLabels.push(s.seatLabel);
        }
        for (const [room, info] of grouped.entries()) {
          io.to(room).emit('seats:updated', {
            trainNumber: info.trainNumber,
            journeyDate: info.journeyDate,
            coach: info.coach,
            reason: 'expired',
            seatNumbers: info.seatNumbers,
            seatLabels: info.seatLabels,
          });
        }
      }

      await Booking.updateMany(
        { status: 'pending_otp', lockExpiresAt: { $lte: new Date() } },
        { $set: { status: 'expired' } }
      );
    } catch (err) {
      console.error('[SWEEPER]', err.message);
    }
  }, 10000);
};

const PORT = Number(process.env.PORT) || 5000;

connectDB()
  .then(async () => {
    loadBaseCatalog();
    await seedTrains();
    await syncCatalogOverrides();
    startLockSweeper();
    server.listen(PORT, () => {
      console.log(`[OSB] Server listening on http://localhost:${PORT}`);
    });

    const shutdown = async () => {
      console.log('\n[OSB] Shutting down gracefully...');
      server.close();
      await disconnectDB();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  })
  .catch(() => {
    process.exit(1);
  });
