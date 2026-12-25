import { useState } from 'react'
import { supabase } from './supabaseClient'

export default function FriendRequests({
  userId, ownUsername, inviterUsername, onInviteSent, busy, setBusy, onAccept,
}) {
  const [username, setUsername] = useState(inviterUsername)
  const [copyState, setCopyState] = useState('')
  const inviteLink = ownUsername
    ? `${window.location.origin}${window.location.pathname}?friendInvite=${encodeURIComponent(ownUsername)}`
    : ''

  async function copyInviteLink() {
    try {
      await navigator.clipboard.writeText(inviteLink)
      setCopyState('copied')
    } catch {
      setCopyState('manual')
    }
  }
  const [requests, setRequests] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function loadRequests() {
    const { data, error } = await supabase.from('friend_requests').select(
      'id, sender_id, sender:profiles!friend_requests_sender_id_fkey(username), recipient:profiles!friend_requests_recipient_id_fkey(username)'
    ).eq('status', 'pending').order('created_at')
    if (error) throw error
    setRequests(data)
  }

  async function run(action) {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action()
    } catch (failure) {
      setError(failure.code === 'P0001' ? failure.message : 'Could not complete the request action. Try checking your requests again.')
    } finally {
      setBusy(false)
    }
  }

  function send(event) {
    event.preventDefault()
    run(async () => {
      const { error } = await supabase.rpc('send_friend_request', { p_username: username })
      if (error) throw error
      setUsername('')
      onInviteSent()
      setMessage('Friend request sent.')
      await loadRequests()
    })
  }

  function respond(id, accept) {
    run(async () => {
      const { data, error } = await supabase.rpc('respond_to_friend_request', {
        p_request_id: id,
        p_accept: accept,
      })
      if (error) throw error
      if (accept && data?.[0]) onAccept(data[0])
      setRequests(current => current.filter(request => request.id !== id))
      setMessage(accept ? 'Friend request accepted.' : 'Friend request declined.')
    })
  }

  return (
    <section className="friend-request-panel">
      {inviterUsername && <p>You were invited by @{inviterUsername}.</p>}
      <form onSubmit={send}>
        <label>
          Username
          <input
            type="text"
            placeholder="Enter their username"
            value={username}
            onChange={event => setUsername(event.target.value)}
            maxLength={20}
            autoCapitalize="none"
            required
          />
        </label>
        <div className="friend-request-actions">
          <button type="button" className="cancel-button" disabled={busy} onClick={() => run(loadRequests)}>
            {requests ? 'Refresh requests' : 'Check requests'}
          </button>
          <button type="submit" className="save-button" disabled={busy || !username.trim()}>Send request</button>
        </div>
      </form>
      {inviteLink && (
        <div className="friend-request-row">
          <button type="button" className="cancel-button" onClick={copyInviteLink}>
            Copy invite link
          </button>
          {copyState === 'copied' && <p className="profile-message" role="status">Link copied.</p>}
          {copyState === 'manual' && (
            <label>
              Copy this link
              <input readOnly value={inviteLink} onFocus={event => event.target.select()} />
            </label>
          )}
        </div>
      )}
      {error && <p className="profile-error" role="alert">{error}</p>}
      {message && <p className="profile-message" role="status">{message}</p>}
      {requests?.length === 0 && <p>No pending requests.</p>}
      {requests?.map(request => {
        const outgoing = request.sender_id === userId
        return (
          <div className="friend-request-row" key={request.id}>
            <span>{outgoing ? 'Sent to' : 'From'} @{outgoing ? request.recipient?.username : request.sender?.username}</span>
            {!outgoing && (
              <div className="friend-request-actions">
                <button type="button" className="profile-edit-button" disabled={busy} onClick={() => respond(request.id, true)}>Accept</button>
                <button type="button" className="profile-remove-button" disabled={busy} onClick={() => respond(request.id, false)}>Decline</button>
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}
