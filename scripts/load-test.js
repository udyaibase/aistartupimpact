// Load test for the public site, to find how many visitors it really handles.
//
// Run it against a STAGING copy with a copy of real data, never against production:
//   brew install k6
//   k6 run -e BASE_URL=https://staging.example.com scripts/load-test.js
//   k6 run -e BASE_URL=https://staging.example.com -e PEAK=2000 scripts/load-test.js
//
// What it does: visitors arrive faster and faster up to PEAK per second (default 300), each doing what a real
// visitor does (open a list, search, open a page, send a view). It fails if more than 1 in 100 requests fail or
// if 95 of 100 requests take longer than 800 ms. Raise PEAK run by run until it fails: the last PEAK that passed
// is your real limit. While it runs, watch the database (Neon) and Redis (Upstash) dashboards.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = (__ENV.BASE_URL || '').replace(/\/$/, '');
const PEAK = Number(__ENV.PEAK || 300);
if (!BASE) throw new Error('Set BASE_URL to your staging site, e.g. -e BASE_URL=https://staging.example.com');
if (/^https?:\/\/(www\.)?udyaibase\.com(?:[:/?#]|$)/i.test(BASE) && __ENV.ALLOW_PRODUCTION !== 'yes') throw new Error('This looks like production. Use a staging copy.');

export const options = {
  scenarios: {
    visitors: {
      executor: 'ramping-arrival-rate',
      startRate: 10, timeUnit: '1s', preAllocatedVUs: 200, maxVUs: Math.max(500, PEAK * 4),
      stages: [
        { target: Math.round(PEAK / 4), duration: '2m' },
        { target: PEAK, duration: '3m' },
        { target: PEAK, duration: '5m' },
        { target: 0, duration: '1m' },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<800', 'p(99)<2000'],
    'http_req_duration{kind:search}': ['p(95)<1000'],
  },
};

const WORDS = ['ai', 'engineer', 'python', 'fintech', 'health', 'data', 'ml', 'remote', 'design', 'robot'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const get = (path, kind) => {
  const r = http.get(`${BASE}${path}`, { tags: { kind } });
  check(r, { 'answered': (x) => x.status === 200 || x.status === 429 });
  return r;
};

export default function () {
  const roll = Math.random();
  if (roll < 0.35) {
    // Read a list page, then search jobs.
    get(pick(['/', '/jobs', '/startups', '/tools', '/news', '/events']), 'page');
    sleep(1);
    get(`/api/jobs/search?q=${pick(WORDS)}`, 'search');
  } else if (roll < 0.6) {
    get(`/api/startups/search?q=${pick(WORDS)}&page=1`, 'search');
    sleep(1);
    get(`/api/startups/search?q=${pick(WORDS)}%20startups%20in%20bengaluru&page=1`, 'search');
  } else if (roll < 0.8) {
    // The box on the home page, as someone types.
    const w = pick(WORDS);
    for (let i = 2; i <= w.length; i++) { get(`/api/home/search?q=${w.slice(0, i)}`, 'search'); sleep(0.2); }
  } else {
    // Open a job and count the view (the counted view is what used to write to the database every time).
    const jobs = get('/api/jobs/search?limit=20', 'search').json('jobs') || [];
    if (jobs.length) {
      const job = pick(jobs);
      get(`/jobs/${job.slug}`, 'page');
      http.post(`${BASE}/api/track`, JSON.stringify({ entityType: 'JOB', entityId: job.id, eventType: 'VIEW' }), { headers: { 'Content-Type': 'application/json' }, tags: { kind: 'track' } });
    }
  }
  sleep(1);
}
