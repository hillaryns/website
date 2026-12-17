export const AUTH_TOKEN_KEY = 'binarycommission_token'
export const AUTH_USER_KEY = 'binarycommission_user'
export const AUTH_EXPIRED_EVENT = 'binarycommission:auth-expired'

export function getStoredToken() {
  return localStorage.getItem(AUTH_TOKEN_KEY)
}

export function getStoredUser() {
  const stored = localStorage.getItem(AUTH_USER_KEY)
  if (!stored) return null

  try {
    return JSON.parse(stored)
  } catch {
    clearStoredAuth()
    return null
  }
}

export function storeAuth({ token, user }) {
  localStorage.setItem(AUTH_TOKEN_KEY, token)
  localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user))
}

export function clearStoredAuth() {
  localStorage.removeItem(AUTH_TOKEN_KEY)
  localStorage.removeItem(AUTH_USER_KEY)
}

export function notifyAuthExpired() {
  clearStoredAuth()
  window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
}
