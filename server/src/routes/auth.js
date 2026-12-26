import express from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { generateOtp, hashOtp, verifyOtpHash } from '../utils/seatLock.js';
import { sendPasswordResetOtpEmail, sendLoginOtpEmail } from '../utils/emailService.js';

const router = express.Router();

const isAdminEmail = (email) => {
  const configured = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return configured.includes(String(email).trim().toLowerCase());
};

const signToken = (userId) => {
  const secret = process.env.JWT_SECRET || 'ritc_dev_jwt_secret_key';
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';
  return jwt.sign({ sub: userId }, secret, { expiresIn });
};

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters long.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ message: 'An account with this email already exists. Please log in.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash,
      phone: phone ? String(phone).trim() : '',
      role: isAdminEmail(normalizedEmail) ? 'admin' : 'user',
    });

    const token = signToken(user._id);
    return res.status(201).json({
      message: 'Account created successfully! Welcome to Online Smart Booking.',
      token,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    console.error('[AUTH REGISTER]', err);
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(err.errors)[0].message });
    }
    return res.status(500).json({ message: 'Unable to create account right now.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    // Auto-elevate if email is listed in ADMIN_EMAILS
    if (isAdminEmail(normalizedEmail) && user.role !== 'admin') {
      user.role = 'admin';
      await user.save();
    }

    const token = signToken(user._id);
    return res.json({
      message: 'Login successful.',
      token,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    console.error('[AUTH LOGIN]', err);
    return res.status(500).json({ message: 'Unable to log in right now.' });
  }
});

// POST /api/auth/login-otp/send — Send 6-digit login OTP to user's email
router.post('/login-otp/send', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ message: 'Please enter your registered email address.' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: 'No account found with this email. Please create an account first.' });
    }

    const otp = generateOtp();
    user.loginOtpHash = hashOtp(otp);
    user.loginOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    const mailRes = await sendLoginOtpEmail({ to: user.email, name: user.name, otp });
    return res.json({
      message:
        mailRes.deliveredVia === 'smtp'
          ? `A 6-digit login OTP has been sent to ${user.email}.`
          : `Login OTP generated for ${user.email}.`,
      deliveredVia: mailRes.deliveredVia,
      devPreviewOtp: mailRes.devPreviewOtp,
    });
  } catch (err) {
    console.error('[LOGIN OTP SEND]', err);
    return res.status(500).json({ message: 'Unable to send login OTP right now.' });
  }
});

// POST /api/auth/login-otp/verify — Verify login OTP and issue JWT session
router.post('/login-otp/verify', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const otp = String(req.body.otp || '').trim();

    if (!email || otp.length !== 6) {
      return res.status(400).json({ message: 'Email and 6-digit OTP are required.' });
    }

    const user = await User.findOne({ email });
    if (!user || !user.loginOtpHash || !user.loginOtpExpiresAt) {
      return res.status(400).json({ message: 'No active login OTP found. Please request a new OTP.' });
    }

    if (new Date(user.loginOtpExpiresAt).getTime() <= Date.now()) {
      user.loginOtpHash = null;
      user.loginOtpExpiresAt = null;
      await user.save();
      return res.status(410).json({ message: 'This OTP has expired. Please request a fresh code.' });
    }

    if (!verifyOtpHash(otp, user.loginOtpHash)) {
      return res.status(400).json({ message: 'Invalid OTP code. Please check your inbox and try again.' });
    }

    user.loginOtpHash = null;
    user.loginOtpExpiresAt = null;
    if (isAdminEmail(email) && user.role !== 'admin') {
      user.role = 'admin';
    }
    await user.save();

    const token = signToken(user._id);
    return res.json({
      message: 'Login successful via Email OTP.',
      token,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    console.error('[LOGIN OTP VERIFY]', err);
    return res.status(500).json({ message: 'Failed to verify login OTP.' });
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user.toSafeJSON() });
});

// POST /api/auth/forgot-password — Send 6-digit password reset OTP to email
router.post('/forgot-password', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ message: 'Please enter your registered email address.' });

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: 'No account found with that email address.' });
    }

    const otp = generateOtp();
    user.resetOtpHash = hashOtp(otp);
    user.resetOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    const mailRes = await sendPasswordResetOtpEmail({ to: user.email, name: user.name, otp });
    return res.json({
      message:
        mailRes.deliveredVia === 'smtp'
          ? `A 6-digit password reset OTP was sent to ${user.email}.`
          : `Password reset OTP generated for ${user.email}. (Dev mode preview shown below.)`,
      deliveredVia: mailRes.deliveredVia,
      devPreviewOtp: mailRes.devPreviewOtp,
    });
  } catch (err) {
    console.error('[FORGOT PASSWORD]', err);
    return res.status(500).json({ message: 'Unable to send reset OTP right now.' });
  }
});

// POST /api/auth/reset-password — Verify OTP and update password
router.post('/reset-password', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const otp = String(req.body.otp || '').trim();
    const newPassword = String(req.body.newPassword || '');

    if (!email || !otp || newPassword.length < 6) {
      return res.status(400).json({
        message: 'Email, 6-digit OTP, and a new password (min 6 characters) are required.',
      });
    }

    const user = await User.findOne({ email });
    if (!user || !user.resetOtpHash || !user.resetOtpExpiresAt) {
      return res.status(400).json({ message: 'No active reset request found. Request a new OTP.' });
    }

    if (new Date(user.resetOtpExpiresAt).getTime() <= Date.now()) {
      user.resetOtpHash = null;
      user.resetOtpExpiresAt = null;
      await user.save();
      return res.status(410).json({ message: 'OTP has expired. Please request a fresh one.' });
    }

    if (!verifyOtpHash(otp, user.resetOtpHash)) {
      return res.status(400).json({ message: 'Invalid OTP code. Please check your email and try again.' });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.resetOtpHash = null;
    user.resetOtpExpiresAt = null;
    await user.save();

    return res.json({ message: 'Password updated successfully! You can now sign in.' });
  } catch (err) {
    console.error('[RESET PASSWORD]', err);
    return res.status(500).json({ message: 'Failed to reset password.' });
  }
});

// GET /api/auth/travellers — Saved frequent co-passengers
router.get('/travellers', requireAuth, async (req, res) => {
  return res.json({ travellers: req.user.savedTravellers || [] });
});

// POST /api/auth/travellers — Save a traveller profile for quick checkout fill
router.post('/travellers', requireAuth, async (req, res) => {
  try {
    const { name, age, gender = 'Male', berthPreference = 'No Preference' } = req.body || {};
    if (!name || !String(name).trim() || !age) {
      return res.status(400).json({ message: 'Traveller name and age are required.' });
    }

    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const list = Array.isArray(user.savedTravellers) ? [...user.savedTravellers] : [];
    const trimmedName = String(name).trim();
    const alreadyExists = list.some((t) => t.name.toLowerCase() === trimmedName.toLowerCase() && Number(t.age) === Number(age));
    if (!alreadyExists) {
      if (list.length >= 10) list.shift();
      list.push({
        _id: crypto.randomBytes(8).toString('hex'),
        name: trimmedName,
        age: Number(age),
        gender,
        berthPreference,
      });
      user.savedTravellers = list;
      await user.save();
    }

    return res.status(201).json({ message: 'Traveller saved for quick booking!', travellers: user.savedTravellers });
  } catch (err) {
    console.error('[SAVE TRAVELLER]', err);
    return res.status(500).json({ message: 'Failed to save traveller.' });
  }
});

// DELETE /api/auth/travellers/:id
router.delete('/travellers/:id', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    const id = String(req.params.id);
    user.savedTravellers = (user.savedTravellers || []).filter((t) => String(t._id) !== id);
    await user.save();
    return res.json({ message: 'Traveller removed.', travellers: user.savedTravellers });
  } catch (err) {
    console.error('[DELETE TRAVELLER]', err);
    return res.status(500).json({ message: 'Failed to remove traveller.' });
  }
});

export default router;
