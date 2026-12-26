import { useEffect, useState } from 'react'
import moment from 'moment-timezone'
import LegalLinks from './LegalLinks'
import { dayIndicator, localMeetingTime, meetingSlots } from './meetingTimes'
import './landing.css'

const sampleFriends = [
  { name: 'Ada', city: 'Istanbul', timezone: 'Europe/Istanbul', color: '#B98568', darkColor: '#E6AA7D' },
  { name: 'Nora', city: 'London', timezone: 'Europe/London', color: '#7895B2', darkColor: '#78C4FF' },
  { name: 'Maya', city: 'New York', timezone: 'America/New_York', color: '#C78391', darkColor: '#FF8FAC' },
  { name: 'Ren', city: 'Tokyo', timezone: 'Asia/Tokyo', color: '#82977C', darkColor: '#B3DC91' },
]
const ownZone = sampleFriends[0].timezone
const meetAvailable = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim())

function clockDifference(minutes) {
  if (!minutes) return 'Same local time'
  const hours = Math.floor(Math.abs(minutes) / 60)
  const remainder = Math.abs(minutes) % 60
  const amount = [hours ? `${hours}h` : '', remainder ? `${remainder}m` : ''].filter(Boolean).join(' ')
  return `${amount} ${minutes > 0 ? 'ahead' : 'behind'}`
}

function SampleClocks({ friends, now, darkMode }) {
  const ownOffset = moment.tz(now, ownZone).utcOffset()
  return (
    <div className="friend-grid landing-clock-grid">
      {friends.map(friend => {
        const local = moment.tz(now, friend.timezone)
        return (
          <article className="friend-card" key={friend.name}
            style={{ '--friend-color': darkMode ? friend.darkColor : friend.color }}>
            <div className="friend-card-top">
              <div><h3>{friend.name}</h3><p>{friend.city}</p></div>
            </div>
            <time className="friend-card-clock" dateTime={local.format()}>{local.format('HH:mm')}</time>
            <div className="friend-card-bottom">
              <span>{clockDifference(local.utcOffset() - ownOffset)}</span>
              <span>{local.format('ddd, D MMM')}</span>
            </div>
          </article>
        )
      })}
    </div>
  )
}

function SamplePlanner({ now }) {
  const [slot, setSlot] = useState(null)
  const date = moment.tz(now, ownZone).format('YYYY-MM-DD')
  const slots = meetingSlots(date, ownZone)
  const defaultSlot = slots.findIndex(time => moment.tz(time, ownZone).format('HH:mm') === '20:00')
  const index = Math.min(slot ?? Math.max(0, defaultSlot), slots.length - 1)
  const time = slots[index]
  const local = localMeetingTime(time, ownZone, date, '24')

  return (
    <div className="dashboard-meeting landing-planner" aria-label="Sample meeting planner">
      <div className="landing-demo-heading">
        <h3>The long-overdue catch-up</h3>
        <p>{moment.tz(time, ownZone).format('ddd, D MMM')}</p>
      </div>
      <div className="meeting-clock-strip landing-meeting-clocks">
        <div className="meeting-clock meeting-clock-self">
          <span>Your time</span><strong>{local.clock}</strong><small>Istanbul</small>
        </div>
        {sampleFriends.slice(1, 3).map(friend => {
          const friendTime = localMeetingTime(time, friend.timezone, date, '24')
          return (
            <div className="meeting-clock" key={friend.name}
              style={{ '--clock-accent': friend.color, '--clock-accent-dark': friend.darkColor }}>
              <span className="meeting-clock-name">{friend.name}</span>
              <strong>{friendTime.clock}</strong>
              <small>{dayIndicator(friendTime.dayOffset) || friend.city}</small>
            </div>
          )
        })}
      </div>
      <div className="meeting-time">
        <input type="range" aria-label="Compare a time in Istanbul" aria-valuetext={`${local.clock} in Istanbul`}
          value={index} min={0} max={slots.length - 1} onChange={event => setSlot(Number(event.target.value))} />
        <div className="meeting-time-markers" aria-hidden="true"><span>Midnight</span><span style={{ left: '50%' }}>Noon</span><span>Midnight</span></div>
      </div>
      {meetAvailable && (
        <div className="landing-demo-actions">
          <button type="button" className="add-button" disabled>Create Google Meet</button>
          <span>Available in the app</span>
        </div>
      )}
    </div>
  )
}

function SampleDates({ now }) {
  const [today] = useState(() => moment.tz(ownZone).startOf('day'))
  const events = [
    { title: 'Nora’s birthday', friend: sampleFriends[1], date: today.clone().add(6, 'days').hour(18) },
    { title: 'A weekend in Istanbul', friend: sampleFriends[2], date: today.clone().add(18, 'days').hour(12) },
  ]
  const remaining = Math.max(0, events[0].date.diff(now, 'seconds'))
  const units = [
    ['Days', Math.floor(remaining / 86400)],
    ['Hours', Math.floor(remaining / 3600) % 24],
    ['Minutes', Math.floor(remaining / 60) % 60],
  ]

  return (
    <div className="landing-dates" aria-label="Example dates and countdown">
      <div className="landing-demo-heading"><h3>Coming up</h3></div>
      <ul className="dashboard-calendar-list">
        {events.map(event => {
          const days = event.date.clone().startOf('day').diff(moment.tz(now, ownZone).startOf('day'), 'days')
          return (
            <li key={event.title}>
              <div className="dashboard-calendar-row">
                <time className="dashboard-calendar-date" dateTime={event.date.format('YYYY-MM-DD')}>
                  <span>{event.date.format('MMM')}</span><strong>{event.date.format('D')}</strong>
                </time>
                <div className="dashboard-calendar-event">
                  <strong>{event.title}</strong>
                  <span><i aria-hidden="true" style={{ backgroundColor: event.friend.color }} />{event.friend.name}</span>
                </div>
                <span className="dashboard-calendar-countdown">{days > 1 ? `In ${days} days` : days === 1 ? 'Tomorrow' : 'Today'}</span>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="countdown-units landing-countdown" aria-label="Countdown to Nora’s birthday">
        {units.map(([label, value]) => (
          <div className="countdown-unit" key={label}><strong>{String(value).padStart(2, '0')}</strong><span>{label}</span></div>
        ))}
      </div>
    </div>
  )
}

const sampleGroups = [
  { name: 'School friends', description: 'The ones who knew me first.', members: [sampleFriends[1], sampleFriends[2]] },
  { name: 'Across the world', description: 'A few time zones apart.', members: [sampleFriends[0], sampleFriends[2], sampleFriends[3]] },
]

function SampleGroups({ darkMode }) {
  const [selected, setSelected] = useState(sampleGroups[0].name)
  const [favorites, setFavorites] = useState(() => new Set())
  const group = sampleGroups.find(item => item.name === selected)
  return (
    <div className="landing-groups" aria-label="Example groups">
      <div className="landing-demo-heading"><h3>Your groups</h3></div>
      <ul className="groups-list">
        {sampleGroups.map(item => (
          <li key={item.name}>
            <button type="button" className="group-list-item" aria-pressed={item.name === selected}
              onClick={() => setSelected(item.name)}>
              <span className="group-list-main"><strong>{item.name}</strong><span>{item.description}</span></span>
              <span className="group-member-count">{item.members.length} members</span>
              <span className="group-arrow" aria-hidden="true">→</span>
            </button>
          </li>
        ))}
      </ul>
      <ul className="group-member-options" aria-label={`${group.name} members`}>
        {group.members.map(friend => (
          <li className="group-member-option" key={friend.name}>
            <span className="group-member-dot" aria-hidden="true" style={{ background: darkMode ? friend.darkColor : friend.color }} />
            <span>{friend.name}</span>
            <small>{friend.city}</small>
            <button type="button" className="favorite-button" aria-pressed={favorites.has(friend.name)}
              aria-label={`${favorites.has(friend.name) ? 'Remove favorite' : 'Favorite'} ${friend.name} in this example`}
              onClick={() => setFavorites(current => {
                const next = new Set(current)
                if (next.has(friend.name)) next.delete(friend.name)
                else next.add(friend.name)
                return next
              })}>{favorites.has(friend.name) ? '♥' : '♡'}</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Feature({ id, heading, subtitle, description, reverse = false, children }) {
  return (
    <section className={`landing-feature ${reverse ? 'landing-feature-reverse' : ''}`} aria-labelledby={id}>
      <div className="landing-feature-copy">
        <h2 id={id}>{heading}</h2>
        {subtitle && <p className="landing-feature-aside"><em>{subtitle}</em></p>}
        <p>{description}</p>
      </div>
      <div className="landing-feature-example">{children}</div>
    </section>
  )
}

export default function LandingPage({ darkMode, onToggleTheme }) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div className="landing-page dashboard-shell">
      <header className="landing-header">
        <div className="landing-container landing-nav">
          <a href="/" className="landing-brand">farlings</a>
          <nav className="landing-nav-actions" aria-label="Main">
            <button type="button" className="theme-toggle" onClick={onToggleTheme} aria-label="Dark mode" aria-pressed={darkMode}>
              <span className="theme-swatch theme-swatch-light" aria-hidden="true" />
              <span className="theme-swatch theme-swatch-dark" aria-hidden="true" />
            </button>
            <a href="/login" className="landing-login">Log in</a>
            <a href="/signup" className="cancel-button landing-signup">Sign up</a>
          </nav>
        </div>
      </header>
      <main className="landing-container">
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-hero-copy">
            <h1 id="landing-title">far is just{' '}<em>where they happen to be.</em></h1>
            <p>Some friends are a five-minute walk away. Others are a nine-hour time difference, two flights and a very optimistic “see you soon.”</p>
            <p>Farlings is for the latter.</p>
            <a className="add-button" href="/signup">start here</a>
          </div>
          <div className="landing-dashboard" aria-label="Example farlings dashboard">
            <div className="landing-demo-heading"><h2>Your people</h2><p>Example dashboard</p></div>
            <SampleClocks friends={sampleFriends.slice(0, 2)} now={now} darkMode={darkMode} />
          </div>
        </section>

        <section className="landing-dictionary" aria-labelledby="landing-definition">
          <h2 id="landing-definition">farling</h2>
          <p className="landing-part-of-speech"><em>noun · plural: farlings</em></p>
          <p>Someone who lives far away but remains part of your everyday life.</p>
          <p><em>Everyone has a farling somewhere.</em></p>
        </section>

        <div className="landing-features">
          <Feature id="landing-timezones" heading="Is it too late to text them?"
            description="See everyone's local time in one place. No more opening the world clock or doing questionable timezone maths.">
            <SampleClocks friends={sampleFriends.slice(2)} now={now} darkMode={darkMode} />
          </Feature>
          <Feature id="landing-meetings" heading="“Let's call at eight.”" subtitle="Eight where, exactly?" reverse
            description="Find a time that works for everyone, compare local times and arrange your next catch-up.">
            <SamplePlanner now={now} />
          </Feature>
          <Feature id="landing-dates" heading="Things worth counting down to."
            description="Birthdays, reunions, visits and the next time you'll finally be in the same place.">
            <SampleDates now={now} />
          </Feature>
          <Feature id="landing-groups" heading="All your little worlds." reverse
            description="School friends, university friends, family and the people you somehow met halfway across the world. Give each circle its own space.">
            <SampleGroups darkMode={darkMode} />
          </Feature>
        </div>

        <section className="landing-closing" aria-labelledby="landing-closing-title">
          <h2 id="landing-closing-title">A little less far.</h2>
          <p><em>Made for my friends, and now yours too.</em></p>
          <a className="add-button" href="/signup">start here</a>
        </section>
      </main>
      <footer className="landing-container landing-footer">
        <a href="/" className="landing-brand">farlings</a>
        <LegalLinks />
      </footer>
    </div>
  )
}
