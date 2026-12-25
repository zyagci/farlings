import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

export default function FriendRequests({
  userId, ownUsername, friendInvite, onInviteHandled, busy, setBusy, onAccept,
}) {
  const [username, setUsername] = useState('')
  const [inviteLink, setInviteLink] = useState('')
  const [copyState, setCopyState] = useState('')
  const [inviteRequestId, setInviteRequestId] = useState(null)
  const [inviteError, setInviteError] = useState('')
  const inviteToken = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(friendInvite)
    ? friendInvite
    : ''
  const legacyInvite = friendInvite && !inviteToken

  function copyInviteLink() {
    run(async () => {
      const { data, error } = await supabase.rpc('create_friend_invite_link')
      if (error) throw error
      const url = new URL(window.location.pathname, window.location.origin)
      url.searchParams.set('friendInvite', data)
      setInviteLink(url.href)
      try {
        await navigator.clipboard.writeText(url.href)
        setCopyState('copied')
      } catch {
        setCopyState('manual')
      }
    })
  }

  const [requests, setRequests] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState(false)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const loadRequests = useCallback(async (signal) => {
    const query = supabase.from('friend_requests').select(
      'id, sender_id, sender:profiles!friend_requests_sender_id_fkey(username), recipient:profiles!friend_requests_recipient_id_fkey(username)'
    ).eq('status', 'pending').order('created_at')
    if (signal) query.abortSignal(signal)
    const { data, error } = await query
    if (signal?.aborted) return
    setLoadError(Boolean(error))
    if (!error) setRequests(data)
  }, [])

  useEffect(() => {
    if (busy) return
    let controller
    async function refresh() {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      if (inviteToken) {
        const { data, error } = await supabase.rpc('claim_friend_invite_link', {
          p_token: inviteToken,
        }).abortSignal(signal)
        if (signal.aborted) return
        setInviteRequestId(data)
        setInviteError(error ? (error.code === 'P0001'
          ? error.message
          : 'Could not open the invite. Try refreshing requests.') : '')
      }
      await loadRequests(signal)
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refresh)
    }
  }, [busy, inviteToken, loadRequests, refreshVersion])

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
      setMessage('Friend request sent.')
    })
  }

  function respond(id, accept) {
    run(async () => {
      const { data, error } = await supabase.rpc('respond_to_friend_request', {
        p_request_id: id,
        p_accept: accept,
      })
      if (error) throw error
      if (accept) {
        if (!data?.[0]) throw new Error('Missing accepted friend')
        onAccept(data[0])
      }
      if (id === inviteRequestId) onInviteHandled()
      setRequests(current => current.filter(request => request.id !== id))
      setMessage(accept ? 'Friend request accepted.' : 'Friend request declined.')
    })
  }

  return (
    <section className="friend-request-panel">
      {legacyInvite && <p>This older link can’t create a request. Ask your friend for a new invite link.</p>}
      {inviteToken && inviteError && <p className="profile-error" role="alert">{inviteError}</p>}
      {inviteToken && !inviteError && requests && !loadError && !requests.some(request => request.id === inviteRequestId) && (
        <p>There’s no pending request to accept for this link.</p>
      )}
      <h3>Pending requests</h3>
      {loadError && <p className="profile-error" role="alert">Could not load pending requests. Try refreshing.</p>}
      {!requests && !loadError && <p role="status">Loading requests…</p>}
      {!loadError && requests?.length === 0 && <p>No pending requests.</p>}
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
      <button type="button" className="cancel-button" disabled={busy} onClick={() => setRefreshVersion(version => version + 1)}>
        Refresh requests
      </button>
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
          <button type="submit" className="save-button" disabled={busy || !username.trim()}>Send request</button>
        </div>
      </form>
      {ownUsername && (
        <div className="friend-request-row">
          <button type="button" className="cancel-button" disabled={busy} onClick={copyInviteLink}>
            Copy invite link
          </button>
          {copyState === 'copied' && <p className="profile-message" role="status">Link copied. One friend can use it within 7 days.</p>}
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
    </section>
  )
}
