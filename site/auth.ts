import { betterAuth } from 'better-auth'
import { nextCookies } from 'better-auth/next-js'
import { Pool } from 'pg'

export function required(key: string) {
  const value = process.env[key]?.trim()
  if (!value) throw new Error('Set ' + key + ' before starting the hosted workspace.')
  return value
}

export function database() {
  return new Pool({ connectionString: required('DATABASE_URL'), max: 4, connectionTimeoutMillis: 5000 })
}

function createAuth() {
  const origin = new URL(required('BETTER_AUTH_URL')).origin
  return betterAuth({
    appName: 'Faunus',
    baseURL: origin,
    secret: required('BETTER_AUTH_SECRET'),
    database: database(),
    trustedOrigins: [origin],
    socialProviders: {
      github: {
        clientId: required('GITHUB_CLIENT_ID'),
        clientSecret: required('GITHUB_CLIENT_SECRET'),
        disableDefaultScope: true,
        scope: ['read:user', 'user:email'],
      },
    },
    session: { expiresIn: 7 * 86400, updateAge: 86400, cookieCache: { enabled: false } },
    account: { updateAccountOnSignIn: false, accountLinking: { enabled: false } },
    databaseHooks: {
      account: { create: { before: async data => ({
        data: { ...data, accessToken: null, refreshToken: null, idToken: null },
      }) } },
    },
    advanced: { cookiePrefix: 'faunus', useSecureCookies: origin.startsWith('https:') },
    onAPIError: { errorURL: origin + '/sign-in' },
    plugins: [nextCookies()],
  })
}

let instance: ReturnType<typeof createAuth> | undefined
export function auth() {
  return instance ??= createAuth()
}

export async function session(headers: Headers) {
  return auth().api.getSession({ headers, query: { disableCookieCache: true } })
}
