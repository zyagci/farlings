import { useEffect, useState } from 'react'
import moment from 'moment-timezone'
import { supabase } from './supabaseClient'

const colors = ['#7895B2', '#C78391', '#82977C', '#A28AB5', '#D98560']

export default function SharedGroupPage({ friendByAccount, onOpenFriend, group, userId, onBack, onLeave, timeFormat, children }) {
  const [members, setMembers] = useState([])
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let active = true
    async function load() {
      const { data, error } = await supabase.rpc('shared_group_member_details', { p_group_id: group.id })
      // Older deployments returned friend time zones without group consent.
      if (active) setMembers(error ? [] : data.filter(row => Object.hasOwn(row, 'city')))
    }
    load()
    window.addEventListener('focus', load)
    const timer = setInterval(() => setNow(Date.now()), 10000)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', load)
    }
  }, [group])

  async function leave() {
    setBusy(true)
    const { error } = await supabase.from('group_members').delete()
      .eq('group_id', group.id).eq('member_user_id', userId).select('id').single()
    setBusy(false)
    if (error) setError('Couldn’t leave the group. Please try again.')
    else onLeave()
  }

  const names = [group.owner_username, ...group.members]
  return (
    <section className="groups-page shared-detail">
      <button className="back-button" onClick={onBack}>← Back to groups</button>
      <div className="groups-page-heading">
        <div>
          <p className="welcome-note">SHARED GROUP</p>
          <h1>{group.name}</h1>
          {group.description && <p className="welcome-description">{group.description}</p>}
        </div>
        {!group.is_owner && !confirmLeave && (
          <button className="profile-remove-button" onClick={() => setConfirmLeave(true)}>Leave group</button>
        )}
      </div>
      {confirmLeave && (
        <div className="group-sharing">
          <p>Leave this group? You’ll need another invitation to rejoin.</p>
          <div className="group-heading-actions">
            <button className="cancel-button" disabled={busy} onClick={() => setConfirmLeave(false)}>Stay</button>
            <button className="profile-remove-button" disabled={busy} onClick={leave}>Leave group</button>
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      {children}
      <div className="group-members-heading"><h2>Members · {names.length}</h2></div>
      <div className="friend-grid">
        {names.map((username, index) => {
          const member = members.find(item => item.username === username)
          const location = [member?.city, member?.country].filter(Boolean).join(', ')
          const friendId = member && friendByAccount[member.id]
          const local = member?.timezone && moment.tz.zone(member.timezone) ? moment.tz(now, member.timezone) : null
          return (
            <article className="friend-card" key={username} style={{ '--friend-color': colors[index % colors.length] }}>
              <div className="friend-card-top">
                <div>
                  <h3>{member?.name || '@' + username}</h3>
                  <p>{member?.name && '@' + username + ' · '}{index === 0 ? 'Owner' : 'Member'}</p>
                  {location && <p>{location}</p>}
                </div>
                {friendId && <button className="group-sharing-text-button" onClick={() => onOpenFriend(friendId)}>Profile</button>}
              </div>
              {local && <>
                <div className="friend-card-clock">{local.format(timeFormat === '12' ? 'h:mm A' : 'HH:mm')}</div>
                <div className="friend-card-bottom">
                  <span>{member.timezone.replaceAll('_', ' ')} · {local.format('[UTC]Z')}</span><span>{local.format('ddd, MMM D')}</span>
                </div>
              </>}
            </article>
          )
        })}
      </div>
    </section>
  )
}
