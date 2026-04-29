import http from 'k6/http'
import { check, sleep } from 'k6'

export const options = {
  vus: 50,
  duration: '30s',
}

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000'

export default function () {
  const res = http.post(
    `${BASE_URL}/v1/auth/otp/request`,
    JSON.stringify({
      channel: 'email',
      destination: 'test@example.com',
    }),
    { headers: { 'Content-Type': 'application/json' } },
  )

  check(res, {
    'status is 200 or 429': (r) => r.status === 200 || r.status === 429,
  })
  sleep(0.5)
}
