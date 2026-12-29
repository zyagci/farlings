import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'

export default function InviteNotifications({ userId, onFriends, onGroups }) {
  const [invites, setInvites] = useState({ friends: [], groups: [] })
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const button = useRef(null)
  useEffect(() => {
    let active = true
    async function refresh() {
      if (document.hidden) return
      const [friends, groups] = await Promise.all([
        supabase.from('friend_requests').select('id, sender:profiles!friend_requests_sender_id_fkey(username)')
          .eq('recipient_id', userId).eq('status', 'pending'),
        supabase.rpc('my_group_invitations'),
      ])
      if (!active) return
      setError(friends.error || groups.error ? 'Some invitations could not be loaded. Try refreshing.' : '')
      setInvites(current => ({ friends: friends.error ? current.friends : friends.data || [], groups: groups.error ? current.groups : groups.data || [] }))
    }
    refresh()
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [userId, open])
  useEffect(() => {
    if (!open) return
    function outside(event) { if (!root.current?.contains(event.target)) setOpen(false) }
    function escape(event) { if (event.key === 'Escape') { setOpen(false); button.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  const count = invites.friends.length + invites.groups.length
  function visit(callback) { setOpen(false); callback() }
  return (
    <div className="invite-notifications" ref={root}>
      <button ref={button} type="button" className="invite-bell" aria-label={`Invitations${count ? `, ${count} pending` : ''}`}
        aria-expanded={open} aria-controls="invite-notification-panel" onClick={() => setOpen(value => !value)}>
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {count > 0 && <span className="invite-dot" />}
      </button>
      {open && <section id="invite-notification-panel" className="invite-notification-panel" aria-label="Invitations">
        <h3>Invitations</h3>
        {error && <p role="alert">{error}</p>}
        {!count && !error && <p>No pending invitations.</p>}
        {invites.friends.map(invite => <button type="button" key={invite.id} onClick={() => visit(onFriends)}>
          <strong>Friend invitation</strong><span>From @{invite.sender?.username || 'a friend'}</span><span>View request →</span>
        </button>)}
        {invites.groups.map(invite => <button type="button" key={invite.id} onClick={() => visit(onGroups)}>
          <strong>{invite.group_name}</strong><span>Group invitation from @{invite.owner_username}</span><span>View invitation →</span>
        </button>)}
      </section>}
    </div>
  )
}
