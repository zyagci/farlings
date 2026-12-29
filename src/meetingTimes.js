import moment from 'moment-timezone'

export function meetingSlots(date, timezone) {
  if (!moment.tz.zone(timezone)) return []
  const start = moment.tz(date, 'YYYY-MM-DD', true, timezone)
  if (!start.isValid() || start.format('YYYY-MM-DD') !== date) return []

  const minutes = 15 * 60 * 1000
  const slots = []
  for (let time = start.valueOf(); moment.tz(time, timezone).format('YYYY-MM-DD') === date; time += minutes) {
    slots.push(time)
  }
  return slots
}

export function localMeetingTime(timestamp, timezone, hostDate, timeFormat) {
  const local = moment.tz(timestamp, timezone)
  const localDate = local.format('YYYY-MM-DD')
  const dayOffset = moment.utc(localDate).diff(moment.utc(hostDate), 'days')
  const hour = local.hour()
  return {
    clock: local.format(timeFormat === '12' ? 'h:mm A' : 'HH:mm'),
    offset: local.format('Z'),
    dayOffset,
    period: hour < 6 ? 'Overnight' : hour < 18 ? 'Daytime' : hour < 22 ? 'Evening' : 'Overnight',
  }
}

export function dayIndicator(days) {
  if (days === 0) return ''
  if (days === 1) return 'Next day'
  if (days === -1) return 'Previous day'
  return days > 0 ? `${days} days later` : `${Math.abs(days)} days earlier`
}

export function calendarTimestamp(timestamp) {
  return moment.utc(timestamp).format('YYYYMMDD[T]HHmmss[Z]')
}

export function googleCalendarUrl({ title, start, end, timezone, details }) {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${calendarTimestamp(start)}/${calendarTimestamp(end)}`,
    ctz: timezone,
    details,
  })
  return `https://calendar.google.com/calendar/render?${params}`
}

function escapeCalendarText(value) {
  return value.replaceAll('\\', '\\\\').replace(/\r\n|\r|\n/g, '\\n')
    .replaceAll(',', '\\,').replaceAll(';', '\\;')
}

function foldCalendarLine(line) {
  const encoder = new TextEncoder()
  let length = 0
  let folded = ''
  for (const character of line) {
    const bytes = encoder.encode(character).length
    if (length + bytes > 75) {
      folded += '\r\n '
      length = 1
    }
    folded += character
    length += bytes
  }
  return folded
}

export function meetingCalendarFile({ id, title, details, start, end, createdAt }) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//farlings//Meeting Planner//EN',
    'BEGIN:VEVENT',
    `UID:${id}@farlings`,
    `DTSTAMP:${calendarTimestamp(createdAt)}`,
    `DTSTART:${calendarTimestamp(start)}`,
    `DTEND:${calendarTimestamp(end)}`,
    `SUMMARY:${escapeCalendarText(title)}`,
    `DESCRIPTION:${escapeCalendarText(details)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].map(foldCalendarLine).join('\r\n') + '\r\n'
}


// Linked profiles must use the time zone returned by the sharing RPC.
// The stored row can contain a UTC placeholder or a profile's former zone.
export function meetingFriendTimezone(friend, linkedFriendIds, sharedFriendDetails) {
  const timezone = linkedFriendIds.has(friend.id) ? sharedFriendDetails[friend.id]?.timezone : friend.timezone
  return timezone && moment.tz.zone(timezone) ? timezone : null
}

// Keep the host's wall time when changing dates. A skipped hour advances
// to the next available slot. Prefer the same offset during a repeated hour.
export function matchingSlot(slots, zone, previous) {
  const prior = previous == null ? null : moment.tz(previous, zone)
  const target = prior?.format('HH:mm') ?? '18:00'
  let fallback = -1
  for (const [index, timestamp] of slots.entries()) {
    const local = moment.tz(timestamp, zone)
    const clock = local.format('HH:mm')
    if (clock === target && (!prior || local.utcOffset() === prior.utcOffset())) return index
    if (fallback < 0 && clock >= target) fallback = index
  }
  return fallback < 0 ? slots.length - 1 : fallback
}
