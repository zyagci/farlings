import { useEffect, useMemo, useRef, useState } from 'react'
import moment from 'moment-timezone'
import GoogleMeetAction from './GoogleMeetAction'
import { calendarTimestamp, dayIndicator, localMeetingTime, meetingSlots } from './meetingTimes'
import './meeting-planner.css'

function formatSchedule(time, timezone, timeFormat) {
  return moment.tz(time, timezone).format(timeFormat === '12' ? 'ddd, MMM D · h:mm A [UTC]Z' : 'ddd, MMM D · HH:mm [UTC]Z')
}

function ClockValue({ value, title }) {
  const [clock, period] = value.split(' ')
  return <strong title={title}>{clock}{period && <span className="meeting-meridiem"> {period}</span>}</strong>
}

function ClockStrip({ hostTime, participants, ownTimezone }) {
  const scroller = useRef(null)
  const clockRow = useRef(null)
  const [scroll, setScroll] = useState({ left: false, right: false })

  useEffect(() => {
    const element = scroller.current
    if (!element) return

    function measure() {
      setScroll({
        left: element.scrollLeft > 1,
        right: element.scrollLeft + element.clientWidth < element.scrollWidth - 1,
      })
    }

    const observer = new ResizeObserver(measure)
    observer.observe(element)
    observer.observe(clockRow.current)
    element.addEventListener('scroll', measure, { passive: true })
    measure()
    return () => {
      observer.disconnect()
      element.removeEventListener('scroll', measure)
    }
  }, [participants.length])

  function move(direction) {
    const element = scroller.current
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollBy({ left: direction * element.clientWidth, behavior: reducedMotion ? 'auto' : 'smooth' })
  }

  return (
    <div className="meeting-clock-strip">
      <div className="meeting-clock meeting-clock-self">
        <span>Your time</span>
        <ClockValue value={hostTime.clock} />
        <small title={ownTimezone}>UTC{hostTime.offset}</small>
      </div>
      {participants.length > 0 ? (
        <div className="meeting-clock-window">
          <div className="meeting-clock-scroll" ref={scroller} tabIndex={0} aria-label="Friends’ local clocks">
            <ul className="meeting-clocks" ref={clockRow}>
              {participants.map(({ id, name, color, dark, time }) => (
                <li className="meeting-clock" key={id} style={{ '--clock-accent': color, '--clock-accent-dark': dark }}>
                  <span className="meeting-clock-name">{name}</span>
                  {time ? (
                    <>
                      <ClockValue value={time.clock} title={`${time.period} · UTC${time.offset}`} />
                      <small>{dayIndicator(time.dayOffset) || time.period}</small>
                    </>
                  ) : <small>Time zone not shared</small>}
                </li>
              ))}
            </ul>
          </div>
          <div className="meeting-clock-arrows" hidden={!scroll.left && !scroll.right}>
            <button type="button" disabled={!scroll.left} aria-label="Previous clocks" onClick={() => move(-1)}>‹</button>
            <button type="button" disabled={!scroll.right} aria-label="More clocks" onClick={() => move(1)}>›</button>
          </div>
        </div>
      ) : (
        <p className="section-subtitle meeting-clock-empty">Choose friends to compare their local times.</p>
      )}
    </div>
  )
}

export default function MeetingPlanner({ friends, groups, ownTimezone, timeFormat, onViewMap }) {
  const [date, setDate] = useState(() => moment.tz(ownTimezone).format('YYYY-MM-DD'))
  const [slot, setSlot] = useState(null)
  const [groupId, setGroupId] = useState('')
  const [friendIds, setFriendIds] = useState([])
  const [search, setSearch] = useState('')
  const [title, setTitle] = useState('')
  const [duration, setDuration] = useState(30)
  const [meetBusy, setMeetBusy] = useState(false)
  const callDialog = useRef(null)

  const slots = useMemo(() => meetingSlots(date, ownTimezone), [date, ownTimezone])
  const selectedSlot = slot ?? Math.max(0, slots.findIndex(time => moment.tz(time, ownTimezone).format('HH:mm') === '18:00'))
  const start = slots[selectedSlot]
  const end = start + duration * 60_000
  const group = groups.find(group => group.id === groupId)
  const selectedFriends = friends.filter(friend => (group?.memberIds ?? friendIds).includes(friend.id))
  const hostTime = start == null ? null : localMeetingTime(start, ownTimezone, date, timeFormat)
  const query = search.trim().toLocaleLowerCase()
  const visibleFriends = friends.filter(friend => friend.name.toLocaleLowerCase().includes(query))
  const visibleGroups = groups.filter(group => group.name.toLocaleLowerCase().includes(query))
  const noonSlot = slots.findIndex(time => moment.tz(time, ownTimezone).format('HH:mm') === '12:00')
  const noonPosition = noonSlot < 0 ? 50 : noonSlot / Math.max(1, slots.length - 1) * 100
  const participants = hostTime ? selectedFriends.map(friend => ({
    ...friend,
    time: friend.timezone ? localMeetingTime(start, friend.timezone, date, timeFormat) : null,
  })) : []
  const eventTitle = title.trim() || 'Time together'
  const hasMeeting = hostTime !== null && participants.length > 0
  let googleUrl = ''

  if (hasMeeting) {
    const summary = [
      eventTitle,
      `${duration} minutes`,
      ...[{ name: 'You', timezone: ownTimezone }, ...participants].map(({ name, timezone }) =>
        timezone ? `${name}: ${formatSchedule(start, timezone, timeFormat)} → ${formatSchedule(end, timezone, timeFormat)}`
          : `${name}: Time zone not shared`
      ),
    ].join('\n')
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: eventTitle,
      dates: `${calendarTimestamp(start)}/${calendarTimestamp(end)}`,
      ctz: ownTimezone,
      details: summary,
    })
    googleUrl = `https://calendar.google.com/calendar/render?${params}`
  }

  return (
    <section className="timezone-overview" aria-labelledby="dashboard-meeting-heading">
      <div className="section-heading">
        <div>
          <h2 id="dashboard-meeting-heading">Find a time together</h2>
          <p className="section-subtitle">Compare a time across your circle.</p>
        </div>
        <div className="meeting-heading-actions">
          <button type="button" className="see-all" onClick={onViewMap}>
            View friends map <span aria-hidden="true">→</span>
          </button>
          <input aria-label="Meeting date" type="date" value={date}
            onChange={event => { setDate(event.target.value); setSlot(null) }} />
        </div>
      </div>
      <div className="dashboard-meeting">
        {hostTime ? (
          <>
            <ClockStrip hostTime={hostTime} participants={participants} ownTimezone={ownTimezone} />
            <div className="meeting-time">
              <input id="meeting-slot" type="range" min="0" max={slots.length - 1} step="1" value={selectedSlot}
                aria-label="Choose your local time" aria-valuetext={`${hostTime.clock}, UTC${hostTime.offset}`}
                onChange={event => setSlot(Number(event.target.value))} />
              <div className="meeting-time-markers" aria-hidden="true">
                <span>Midnight</span>
                <span style={{ left: `${noonPosition}%` }}>Noon</span>
                <span>Midnight</span>
              </div>
            </div>
          </>
        ) : (
          <p className="section-subtitle">{date ? 'This date has no local time slots. Choose another date.' : 'Choose a date to set the time.'}</p>
        )}

        <div className="meeting-footer">
          <details className="meeting-people">
            <summary>
              {group?.name ?? (friendIds.length ? `${friendIds.length} selected` : 'Select participants')}
            </summary>
            <div className="meeting-people-options">
              <input type="search" aria-label="Search friends and groups" placeholder="Search friends and groups"
                value={search} onChange={event => setSearch(event.target.value)} />
              <div className="meeting-people-results">
                {visibleGroups.length > 0 && (
                  <fieldset>
                    <legend>Groups</legend>
                    {visibleGroups.map(option => (
                      <label key={option.id}>
                        <input type="checkbox" checked={option.id === groupId}
                          onChange={event => setGroupId(event.target.checked ? option.id : '')} />
                        {option.name}
                      </label>
                    ))}
                  </fieldset>
                )}
                {visibleFriends.length > 0 && (
                  <fieldset>
                    <legend>Friends</legend>
                    {visibleFriends.map(friend => (
                      <label key={friend.id}>
                        <input type="checkbox" checked={(group?.memberIds ?? friendIds).includes(friend.id)}
                          onChange={event => {
                            const checked = event.target.checked
                            const current = group ? group.memberIds.filter(id => friends.some(item => item.id === id)) : friendIds
                            setGroupId('')
                            setFriendIds(checked ? [...current, friend.id] : current.filter(id => id !== friend.id))
                          }} />
                        {friend.name}
                      </label>
                    ))}
                  </fieldset>
                )}
                {visibleFriends.length === 0 && visibleGroups.length === 0 && (
                  <p className="section-subtitle">No matching friends or groups.</p>
                )}
              </div>
            </div>
          </details>
          <button type="button" className="add-button" disabled={!hasMeeting}
            onClick={() => callDialog.current.showModal()}>Plan a call</button>
        </div>
      </div>

      <dialog ref={callDialog} className="friend-modal meeting-dialog" aria-labelledby="dashboard-call-heading"
        onCancel={event => {
          if (meetBusy) event.preventDefault()
        }}
        onClick={event => {
          if (!meetBusy && event.target === event.currentTarget) callDialog.current.close()
        }}>
        <div className="modal-heading">
          <div>
            <h2 id="dashboard-call-heading">Plan a call</h2>
            {hostTime && <p>{formatSchedule(start, ownTimezone, timeFormat)}</p>}
          </div>
          <button type="button" className="modal-close" aria-label="Close call planner" disabled={meetBusy}
            onClick={() => callDialog.current.close()}>×</button>
        </div>

        <div className="meeting-call-fields">
          <label className="meeting-field">Event title
            <input type="text" value={title} maxLength={100} placeholder="Time together" disabled={meetBusy}
              onChange={event => setTitle(event.target.value)} />
          </label>
          <label className="meeting-field">Duration
            <select value={duration} disabled={meetBusy} onChange={event => setDuration(Number(event.target.value))}>
              {[15, 30, 45, 60, 90, 120].map(minutes => <option key={minutes} value={minutes}>{minutes} min</option>)}
            </select>
          </label>
        </div>

        {hasMeeting && (
          <div className="meeting-export">
            <GoogleMeetAction title={eventTitle} start={start} end={end} timezone={ownTimezone}
              googleUrl={googleUrl} onBusyChange={setMeetBusy} />
          </div>
        )}
      </dialog>
    </section>
  )
}
