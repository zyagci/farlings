import { useEffect, useMemo, useRef, useState } from 'react'
import moment from 'moment-timezone'
import { googleCalendarUrl, meetingCalendarFile, dayIndicator, localMeetingTime, matchingSlot, meetingSlots } from './meetingTimes'
import './meeting-planner.css'

function downloadCalendar(event) {
  const file = meetingCalendarFile({ ...event, id: crypto.randomUUID(), createdAt: Date.now() })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([file], { type: 'text/calendar;charset=utf-8' }))
  link.download = 'farlings.ics'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function formatSchedule(time, timezone, timeFormat) {
  return moment.tz(time, timezone).format(timeFormat === '12' ? 'ddd, MMM D · h:mm A [UTC]Z' : 'ddd, MMM D · HH:mm [UTC]Z')
}

function ClockValue({ value, title }) {
  const [clock, period] = value.split(' ')
  return <strong title={title}>{clock}{period && <span className="meeting-meridiem"> {period}</span>}</strong>
}

function ClockStrip({ hostTime, participants, ownTimezone, emptyMessage }) {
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
                  <span className="meeting-clock-name" title={name}>{name}</span>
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
        <p className="section-subtitle meeting-clock-empty">{emptyMessage}</p>
      )}
    </div>
  )
}

export default function MeetingPlanner({ friends, groups, ownTimezone, timeFormat, onViewMap, onAddFriend, currentTime }) {
  const [date, setDate] = useState(() => moment.tz(ownTimezone).format('YYYY-MM-DD'))
  const [preferredTime, setPreferredTime] = useState(null)
  const [groupId, setGroupId] = useState('')
  const [friendIds, setFriendIds] = useState([])
  const [search, setSearch] = useState('')
  const [title, setTitle] = useState('')
  const [duration, setDuration] = useState(30)
  const callDialog = useRef(null)
  const peopleMenu = useRef(null)

  useEffect(() => {
    function closeOutside(event) {
      if (peopleMenu.current?.open && !peopleMenu.current.contains(event.target)) peopleMenu.current.open = false
    }

    function closeOnEscape(event) {
      if (event.key !== 'Escape' || !peopleMenu.current?.open) return
      const menu = peopleMenu.current
      const hadFocus = menu.contains(document.activeElement)
      menu.open = false
      if (hadFocus) menu.querySelector('summary')?.focus()
    }

    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  const slots = useMemo(() => meetingSlots(date, ownTimezone), [date, ownTimezone])
  const selectedSlot = useMemo(() => matchingSlot(slots, ownTimezone, preferredTime), [slots, ownTimezone, preferredTime])
  const start = slots[selectedSlot]
  const end = start + duration * 60_000
  const group = groups.find(group => group.id === groupId)
  const selectedFriends = friends.filter(friend => (group?.memberIds ?? friendIds).includes(friend.id))
  const allSelected = friends.length > 0 && selectedFriends.length === friends.length
  const hostTime = start == null ? null : localMeetingTime(start, ownTimezone, date, timeFormat)
  const query = search.trim().toLocaleLowerCase()
  const visibleFriends = friends.filter(friend => friend.name.toLocaleLowerCase().includes(query))
  const visibleGroups = groups.filter(group => group.name.toLocaleLowerCase().includes(query))
  const noonSlot = useMemo(() => slots.findIndex(time =>
    moment.tz(time, ownTimezone).format('HH:mm') === '12:00'
  ), [slots, ownTimezone])
  const noonPosition = noonSlot < 0 ? 50 : noonSlot / Math.max(1, slots.length - 1) * 100
  const participants = hostTime ? selectedFriends.map(friend => ({
    ...friend,
    time: friend.timezone ? localMeetingTime(start, friend.timezone, date, timeFormat) : null,
  })) : []
  const eventTitle = title.trim() || 'Time together'
  const hasMeeting = hostTime !== null && participants.length > 0
  let emptyMessage = 'Your friends’ clocks will appear here.'
  if (!friends.length) emptyMessage = 'Add a friend to compare local times.'
  else if (group) emptyMessage = 'This group has no other members.'
  let event = null

  if (hasMeeting) {
    const summary = [
      eventTitle,
      `${duration} minutes`,
      ...[{ name: 'You', timezone: ownTimezone }, ...participants].map(({ name, timezone }) =>
        timezone ? `${name}: ${formatSchedule(start, timezone, timeFormat)} → ${formatSchedule(end, timezone, timeFormat)}`
          : `${name}: Time zone not shared`
      ),
    ].join('\n')
    event = { title: eventTitle, start, end, timezone: ownTimezone, details: summary }
  }

  return (
    <section className="timezone-overview" aria-labelledby="dashboard-meeting-heading">
      <div className="section-heading">
        <div>
          <h2 id="dashboard-meeting-heading">Find a time together</h2>
          <p className="section-subtitle">
            {friends.length ? 'Choose friends, then slide to compare local times.' : 'Compare local times with friends around the world.'}
          </p>
        </div>
        <button type="button" className="cancel-button" onClick={onViewMap}>
          View friends map →
        </button>
      </div>
      <div className="dashboard-meeting">
        <div className="meeting-controls">
          <div className="meeting-people-control">
            <span className="meeting-control-label" id="meeting-people-label">Choose friends</span>
            {friends.length ? (
              <details ref={peopleMenu} className="meeting-people"
                onToggle={event => { if (!event.currentTarget.open) setSearch('') }}>
                <summary aria-labelledby="meeting-people-label meeting-people-selection">
                  <span id="meeting-people-selection">
                    {group?.name ?? (selectedFriends.length ? `${selectedFriends.length} selected` : 'Friends or groups')}
                  </span>
                </summary>
                <div className="meeting-people-options">
                  <input type="search" aria-label="Search friends and groups" placeholder="Search friends and groups"
                    value={search} onChange={event => setSearch(event.target.value)} />
                  <button type="button" className="cancel-button meeting-toggle-all" onClick={() => {
                    setGroupId('')
                    setFriendIds(allSelected ? [] : friends.map(friend => friend.id))
                  }}>
                    {allSelected ? 'Deselect all' : 'Select all'}
                  </button>
                  <div className="meeting-people-results">
                    {visibleGroups.length > 0 && (
                      <fieldset>
                        <legend>Groups</legend>
                        {visibleGroups.map(option => (
                          <label key={option.id}>
                            <input type="checkbox" checked={option.id === groupId}
                              onChange={event => {
                                setFriendIds([])
                                setGroupId(event.target.checked ? option.id : '')
                              }} />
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
            ) : (
              <button type="button" className="add-button" onClick={onAddFriend}>+ Add a friend</button>
            )}
          </div>
          <label className="meeting-date-label">
            <span>Meeting date</span>
            <input type="date" value={date} onChange={event => setDate(event.target.value)} />
          </label>
        </div>
        {hostTime ? (
          <>
            <ClockStrip hostTime={hostTime} participants={participants} ownTimezone={ownTimezone}
              emptyMessage={emptyMessage} />
            <div className="meeting-time">
              <input id="meeting-slot" type="range" min="0" max={slots.length - 1} step="1" value={selectedSlot}
                aria-label="Choose your local time" aria-valuetext={`${hostTime.clock}, UTC${hostTime.offset}`}
                onChange={event => setPreferredTime(slots[Number(event.target.value)])} />
              <div className="meeting-time-markers" aria-hidden="true">
                <span>Midnight</span>
                <span style={{ left: `${noonPosition}%` }}>Noon</span>
                <span>{timeFormat === '12' ? '11:45 PM' : '23:45'}</span>
              </div>
            </div>
          </>
        ) : (
          <p className="section-subtitle">{date ? 'This date has no local time slots. Choose another date.' : 'Choose a date to set the time.'}</p>
        )}

        {friends.length > 0 && (
          <div className="meeting-footer">
            {hostTime && (
              <p className="section-subtitle" role="status">
                {hasMeeting ? (
                  <>
                    {moment.tz(start, ownTimezone).format('ddd, MMM D')} · {hostTime.clock} your time
                    {start < currentTime && <strong> · In the past</strong>}
                  </>
                ) : 'Select at least one friend to plan a call.'}
              </p>
            )}
            <button type="button" className="add-button" disabled={!hasMeeting}
              onClick={() => callDialog.current.showModal()}>Plan a call</button>
          </div>
        )}
      </div>

      <dialog ref={callDialog} className="friend-modal meeting-dialog" aria-labelledby="dashboard-call-heading"
        onClick={event => {
          if (event.target !== event.currentTarget) return
          const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
          if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
            callDialog.current.close()
          }
        }}>
        <div className="modal-heading">
          <div>
            <h2 id="dashboard-call-heading">Plan a call</h2>
            {hostTime && <p>{formatSchedule(start, ownTimezone, timeFormat)}</p>}
          </div>
          <button type="button" className="modal-close" aria-label="Close call planner"
            onClick={() => callDialog.current.close()}>×</button>
        </div>

        <p className="meeting-invite-note section-subtitle">
          Share the event or link yourself. Friends won’t be invited automatically.
        </p>
        <div className="meeting-call-fields">
          <label className="meeting-field">Event title
            <input type="text" value={title} maxLength={100} placeholder="Time together"
              onChange={event => setTitle(event.target.value)} />
          </label>
          <label className="meeting-field">Duration
            <select value={duration} onChange={event => setDuration(Number(event.target.value))}>
              {[15, 30, 45, 60, 90, 120].map(minutes => <option key={minutes} value={minutes}>{minutes} min</option>)}
            </select>
          </label>
        </div>

        {hasMeeting && (
          <div className="meeting-export">
            <div className="meeting-export-actions">
              <a className="cancel-button" href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer">
                Add to Google Calendar
              </a>
              <button type="button" className="cancel-button" onClick={() => downloadCalendar(event)}>
                Download calendar file
              </button>
            </div>
            <p className="section-subtitle">You can add Google Meet in Calendar before saving.</p>
          </div>
        )}
      </dialog>
    </section>
  )
}
