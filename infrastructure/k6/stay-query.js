import http from 'k6/http'
import { check, sleep } from 'k6'

export const options = {
  vus: 100,
  duration: '60s',
  thresholds: {
    http_req_duration: ['p(95)<800'],
  },
}

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000'
const TOKEN = __ENV.TOKEN || 'test-token'
const TRIP_ID = __ENV.TRIP_ID || '00000000-0000-0000-0000-000000000001'

export default function () {
  const res = http.get(`${BASE_URL}/v1/trips/${TRIP_ID}/stays`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  })

  check(res, {
    'status is 200 or 401': (r) => r.status === 200 || r.status === 401,
    'response time < 800ms': (r) => r.timings.duration < 800,
  })
  sleep(1)
}
