import assert from 'node:assert/strict'

export const testScreen = { widthCssPx: 1280, heightCssPx: 800, devicePixelRatio: 1 }

/**
 * Pairs a browser with a display the way a kiosk does (HAK-405): the screen asks to be added, the Owner approves its
 * code onto the display, and the screen claims its pairing with its secret. Returns the claim response, which sets the
 * haku_display cookie.
 */
export async function pairDisplay(app, { origin, ownerCookie, displayId, screen = testScreen, userAgent }) {
  const send = (method, url, payload, headers = {}) => app.inject({
    method, url: '/api/v1' + url, payload, headers: { origin, ...(userAgent ? { 'user-agent': userAgent } : {}), ...headers },
  })
  const asked = await send('POST', '/display-requests', { screen })
  assert.equal(asked.statusCode, 201, asked.body)
  const { code, secret } = asked.json()
  const approved = await send('POST', '/display-requests/approve', { code, target: { kind: 'existing', displayId } }, { cookie: ownerCookie })
  assert.equal(approved.statusCode, 200, approved.body)
  const claimed = await send('POST', '/display-requests/current/claim', undefined, { 'x-haku-display-request': secret })
  assert.equal(claimed.statusCode, 201, claimed.body)
  return claimed
}

/** The haku_display cookie a claim set, ready for a cookie header. */
export const displayCookieOf = response => response.headers['set-cookie'].split(';')[0]
