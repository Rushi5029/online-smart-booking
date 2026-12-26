// Automated Concurrency Stress Test for Online Smart Booking
// Verifies that when 5 users attempt to lock the exact same seat at the exact same millisecond,
// strictly 1 succeeds (HTTP 200) and all 4 others receive HTTP 409 Conflict ("already occupied").
//
// Usage: npm run test:concurrency  (with server running on http://localhost:5000)

const BASE = process.env.API_URL || 'http://localhost:5000/api';
const TEST_TRAIN = '12951';
const TEST_DATE = '2026-12-30';
const TEST_COACH = 'B1';
const TEST_SEAT = 24;

async function ensureUser(idx) {
  const email = `concurrency-u${idx}@osb-test.in`;
  const password = 'password123';
  const name = `Race Tester ${idx}`;

  let res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  if (res.status === 401) {
    res = await fetch(`${BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    });
  }

  const data = await res.json();
  if (!res.ok) throw new Error(`User ${idx} auth failed: ${data.message}`);
  return { email, token: data.token };
}

async function run() {
  console.log(`\n[TEST] Preparing 5 concurrent users against ${BASE}...`);
  const users = await Promise.all([1, 2, 3, 4, 5].map(ensureUser));

  // Ensure the target seat is clean before racing
  await Promise.all(
    users.map((u) =>
      fetch(`${BASE}/seats/release`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${u.token}`,
        },
        body: JSON.stringify({
          trainNumber: TEST_TRAIN,
          journeyDate: TEST_DATE,
          coach: TEST_COACH,
          seatNumbers: [TEST_SEAT],
        }),
      })
    )
  );

  // Fire all 5 lock requests simultaneously!
  console.log(`[TEST] Firing 5 simultaneous POST /seats/lock requests for ${TEST_COACH}-${TEST_SEAT}...`);
  const results = await Promise.all(
    users.map(async (u, idx) => {
      const res = await fetch(`${BASE}/seats/lock`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${u.token}`,
        },
        body: JSON.stringify({
          trainNumber: TEST_TRAIN,
          journeyDate: TEST_DATE,
          coach: TEST_COACH,
          seatNumbers: [TEST_SEAT],
          demoShortLock: true,
        }),
      });
      const body = await res.json();
      return { user: `User ${idx + 1}`, token: u.token, status: res.status, message: body.message, code: body.code };
    })
  );

  const winners = results.filter((r) => r.status === 200);
  const blocked = results.filter((r) => r.status === 409);

  console.table(results.map(({ user, status, code, message }) => ({ user, status, code: code || '-', message })));

  // Clean up winner's lock
  if (winners.length > 0) {
    await fetch(`${BASE}/seats/release`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${winners[0].token}`,
      },
      body: JSON.stringify({
        trainNumber: TEST_TRAIN,
        journeyDate: TEST_DATE,
        coach: TEST_COACH,
        seatNumbers: [TEST_SEAT],
      }),
    });
  }

  if (winners.length !== 1 || blocked.length !== 4) {
    console.error(`\n[FAIL] Expected 1 winner & 4 blocked (409). Got ${winners.length} winners, ${blocked.length} blocked.`);
    process.exit(1);
  }

  console.log(`\n[PASS] Atomic seat lock verified! Strictly 1 of 5 users locked ${TEST_COACH}-${TEST_SEAT}; 4 were blocked with 409 Conflict.\n`);
}

run().catch((err) => {
  console.error('[ERROR]', err);
  process.exit(1);
});
