import moment from 'moment-timezone'

export const accountTimezones = moment.tz.names()

export function deviceTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

export function readAccountTimezone(user) {
  const metadata = user?.user_metadata
  const value = metadata?.timezone || metadata?.data?.timezone
  if (typeof value !== 'string') return ''
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return value
  } catch {
    return ''
  }
}
