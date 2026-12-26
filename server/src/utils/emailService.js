// SMTP mailer for Online Smart Booking (OTPs, resets, and ticket confirmations)
import nodemailer from 'nodemailer';

let cachedTransporter = null;
let isSmtpConfigured = false;

const getTransporter = async () => {
  if (cachedTransporter) {
    return { transporter: cachedTransporter, isSmtpConfigured };
  }

  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();

  if (host && user && pass) {
    cachedTransporter = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: String(process.env.SMTP_SECURE).toLowerCase() === 'true',
      auth: { user, pass },
    });
    isSmtpConfigured = true;
    console.log(`[MAIL] SMTP configured via ${host} (${user})`);
    return { transporter: cachedTransporter, isSmtpConfigured };
  }

  isSmtpConfigured = false;
  return { transporter: null, isSmtpConfigured: false };
};

export const sendOtpEmail = async ({ to, passengerName, otp, pnr, trainLabel, seats, journeyDate, expiresMinutes }) => {
  const { transporter, isSmtpConfigured: smtpReady } = await getTransporter();
  const from = process.env.SMTP_FROM || 'Online Smart Booking <no-reply@onlinesmartbooking.in>';

  const subject = `Online Smart Booking OTP ${otp} — Confirm Ticket (PNR ${pnr})`;
  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #d1fae5; border-radius: 16px; overflow: hidden; background: #ffffff;">
      <div style="background: linear-gradient(135deg, #064e3b 0%, #0f766e 100%); color: #ffffff; padding: 24px 28px;">
        <div style="font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #6ee7b7; font-weight: 700;">Online Smart Booking</div>
        <h1 style="margin: 6px 0 0; font-size: 22px; font-weight: 700;">Payment Verification OTP</h1>
      </div>
      <div style="padding: 28px;">
        <p style="margin: 0 0 14px; color: #334155; font-size: 15px;">Hello <strong>${passengerName}</strong>,</p>
        <p style="margin: 0 0 20px; color: #475569; font-size: 14px; line-height: 1.6;">
          Your seat(s) are temporarily locked for <strong>${expiresMinutes} minutes</strong>. Enter the one-time password below to complete your payment and confirm your ticket.
        </p>
        <div style="background: #f0fdfa; border: 2px dashed #14b8a6; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 22px;">
          <div style="font-size: 12px; color: #0f766e; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 6px;">Your 6-Digit OTP</div>
          <div style="font-size: 36px; font-weight: 800; letter-spacing: 10px; color: #064e3b; font-family: monospace;">${otp}</div>
        </div>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #334155; margin-bottom: 18px;">
          <tr><td style="padding: 6px 0; color: #64748b;">Train</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${trainLabel}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Journey Date</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${journeyDate}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Seat(s)</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${seats}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Ref PNR</td><td style="padding: 6px 0; text-align: right; font-weight: 600; font-family: monospace;">${pnr}</td></tr>
        </table>
        <p style="margin: 0; font-size: 12px; color: #94a3b8; line-height: 1.5;">
          If you exit the booking page or do not enter this OTP before your 10-minute seat lock expires, the seat(s) will immediately be released for other passengers.
        </p>
      </div>
    </div>
  `;

  if (smtpReady && transporter) {
    await transporter.sendMail({
      from,
      to,
      subject,
      text: `Your Online Smart Booking OTP is ${otp} for ${trainLabel} (${seats}) on ${journeyDate}. PNR: ${pnr}. Expires in ${expiresMinutes} minutes.`,
      html,
    });
    return { deliveredVia: 'smtp', devPreviewOtp: null };
  }

  console.log('\n======================================================');
  console.log(`[OSB DEV EMAIL OTP] To: ${to}`);
  console.log(`Train: ${trainLabel} | Seats: ${seats} | Date: ${journeyDate}`);
  console.log(`PNR: ${pnr} | OTP: ${otp} (valid ${expiresMinutes} mins)`);
  console.log('Add SMTP_HOST/SMTP_USER/SMTP_PASS in server/.env for real email delivery.');
  console.log('======================================================\n');

  return {
    deliveredVia: 'dev_console',
    devPreviewOtp: process.env.NODE_ENV === 'production' ? null : otp,
  };
};

export const sendTicketConfirmationEmail = async ({ to, booking }) => {
  const { transporter, isSmtpConfigured: smtpReady } = await getTransporter();
  if (!smtpReady || !transporter) {
    console.log(`[OSB DEV EMAIL] Booking confirmation sent for PNR ${booking.pnr} -> ${to}`);
    return;
  }

  const from = process.env.SMTP_FROM || 'Online Smart Booking <no-reply@onlinesmartbooking.in>';
  const seatsList = booking.passengers.map((p) => `${p.seatLabel} (${p.name})`).join(', ');

  await transporter.sendMail({
    from,
    to,
    subject: `Ticket Confirmed! PNR ${booking.pnr} — ${booking.trainNumber} ${booking.trainName}`,
    text: `Your Online Smart Booking e-ticket is confirmed! PNR: ${booking.pnr}. Train: ${booking.trainNumber} ${booking.trainName}. Route: ${booking.fromStation.code} -> ${booking.toStation.code} on ${booking.journeyDate}. Seats: ${seatsList}. Total Paid: INR ${booking.totalFare}.`,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #d1fae5; border-radius: 16px; overflow: hidden;">
        <div style="background: #065f46; color: #fff; padding: 24px 28px;">
          <div style="font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #a7f3d0;">Online Smart Booking E-Ticket</div>
          <h1 style="margin: 6px 0 0; font-size: 22px;">PNR: ${booking.pnr}</h1>
        </div>
        <div style="padding: 24px 28px; color: #1e293b;">
          <p style="margin-top: 0;"><strong>${booking.trainNumber} — ${booking.trainName}</strong></p>
          <p>${booking.fromStation.name} (${booking.fromStation.code}) → ${booking.toStation.name} (${booking.toStation.code})</p>
          <p>Date: <strong>${booking.journeyDate}</strong> | Class: <strong>${booking.classCode}</strong> | Coach: <strong>${booking.coach}</strong></p>
          <p>Passengers: <strong>${seatsList}</strong></p>
          <p style="font-size: 18px; font-weight: 700; color: #065f46;">Total Paid: ₹${booking.totalFare.toLocaleString('en-IN')}</p>
          <p style="font-size: 12px; color: #64748b;">Wishing you a safe and pleasant journey!</p>
        </div>
      </div>
    `,
  });
};

export const sendPasswordResetOtpEmail = async ({ to, name, otp }) => {
  const { transporter, isSmtpConfigured: smtpReady } = await getTransporter();
  if (smtpReady && transporter) {
    const from = process.env.SMTP_FROM || 'Online Smart Booking <no-reply@onlinesmartbooking.in>';
    await transporter.sendMail({
      from,
      to,
      subject: `Password Reset OTP: ${otp} — Online Smart Booking`,
      text: `Hello ${name}, your password reset OTP is ${otp}. Valid for 10 minutes.`,
      html: `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #d1fae5; border-radius: 16px; overflow: hidden;">
          <div style="background: #064e3b; color: #fff; padding: 20px 26px;">
            <div style="font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #6ee7b7;">Online Smart Booking</div>
            <h1 style="margin: 4px 0 0; font-size: 20px;">Password Reset Verification</h1>
          </div>
          <div style="padding: 24px 26px; color: #1e293b;">
            <p>Hello <strong>${name}</strong>, use this 6-digit OTP to reset your password (valid for 10 minutes):</p>
            <div style="background: #f0fdfa; border: 2px dashed #14b8a6; border-radius: 12px; padding: 16px; text-align: center; font-size: 32px; font-weight: 800; letter-spacing: 8px; font-family: monospace; color: #064e3b;">${otp}</div>
          </div>
        </div>
      `,
    });
    return { deliveredVia: 'smtp', devPreviewOtp: null };
  }

  console.log(`\n[OSB DEV PASSWORD RESET OTP] To: ${to} | OTP: ${otp} (valid 10 mins)\n`);
  return {
    deliveredVia: 'dev_console',
    devPreviewOtp: process.env.NODE_ENV === 'production' ? null : otp,
  };
};

export const sendLoginOtpEmail = async ({ to, name, otp }) => {
  const { transporter, isSmtpConfigured: smtpReady } = await getTransporter();
  if (smtpReady && transporter) {
    const from = process.env.SMTP_FROM || 'Online Smart Booking <no-reply@onlinesmartbooking.in>';
    await transporter.sendMail({
      from,
      to,
      subject: `Login OTP: ${otp} — Online Smart Booking`,
      text: `Hello ${name}, your Online Smart Booking sign-in OTP is ${otp}. Valid for 10 minutes.`,
      html: `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #d1fae5; border-radius: 16px; overflow: hidden; background: #ffffff;">
          <div style="background: linear-gradient(135deg, #064e3b 0%, #0f766e 100%); color: #fff; padding: 22px 26px;">
            <div style="font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #6ee7b7; font-weight: 700;">Online Smart Booking</div>
            <h1 style="margin: 5px 0 0; font-size: 20px;">Sign-In Verification OTP</h1>
          </div>
          <div style="padding: 26px; color: #1e293b;">
            <p style="margin-top: 0;">Hello <strong>${name}</strong>,</p>
            <p style="font-size: 14px; color: #475569;">Enter this 6-digit one-time password to sign in to your account (valid for <strong>10 minutes</strong>):</p>
            <div style="background: #f0fdfa; border: 2px dashed #14b8a6; border-radius: 12px; padding: 18px; text-align: center; margin: 20px 0;">
              <div style="font-size: 36px; font-weight: 800; letter-spacing: 10px; font-family: monospace; color: #064e3b;">${otp}</div>
            </div>
            <p style="margin-bottom: 0; font-size: 12px; color: #94a3b8;">If you didn’t request this sign-in code, you can safely ignore this email.</p>
          </div>
        </div>
      `,
    });
    return { deliveredVia: 'smtp', devPreviewOtp: null };
  }

  console.log(`\n[OSB DEV LOGIN OTP] To: ${to} | OTP: ${otp} (valid 10 mins)\n`);
  return {
    deliveredVia: 'dev_console',
    devPreviewOtp: process.env.NODE_ENV === 'production' ? null : otp,
  };
};
