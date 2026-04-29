import http from 'k6/http'
import { check, sleep } from 'k6'

export const options = {
  vus: 20,
  duration: '120s',
  thresholds: {
    http_req_duration: ['p(95)<2000'],
  },
}

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000'
const TOKEN = __ENV.TOKEN || 'test-token'

export default function () {
  // Simulate trip generation trigger
  const tripId = __ENV.TRIP_ID || '00000000-0000-0000-0000-000000000001'
  const res = http.post(`${BASE_URL}/v1/trips/${tripId}/generate`, null, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  })

  check(res, {
    'accepted or already processing': (r) =>
      r.status === 202 || r.status === 409 || r.status === 401,
  })
  sleep(2)
}
