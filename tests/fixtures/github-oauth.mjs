// Replace only GitHub's server-to-server responses in the isolated test process.
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.BETTER_AUTH_URL) ||
    process.env.GITHUB_CLIENT_ID !== 'faunus-test' || new URL(process.env.DATABASE_URL).hostname !== '127.0.0.1')
  throw new Error('GitHub fixtures require a disposable local server.')

const original = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(input.url || input)
  if (url.href === 'https://github.com/login/oauth/access_token') {
    const code = new URLSearchParams(init.body).get('code')
    if (!['alice', 'bob'].includes(code)) return Response.json({ error: 'bad_verification_code' })
    return Response.json({ access_token: code, token_type: 'bearer', scope: 'user:email read:user' })
  }
  if (url.origin === 'https://api.github.com') {
    const name = new Headers(init?.headers || input.headers).get('authorization').split(' ')[1]
    const email = name + '@example.invalid'
    if (url.pathname === '/user/emails') return Response.json([{ email, primary: true, verified: true }])
    if (url.pathname === '/user') return Response.json({ id: name === 'alice' ? 1 : 2, login: name, name, email })
  }
  if (url.hostname !== '127.0.0.1') throw new Error('Unexpected external request in test')
  return original(input, init)
}
