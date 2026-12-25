import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

async function callGroupFunction(name, args) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data
}

export default function GroupSharing({ userId, groupId, inviteToken, onDismissInvite }) {
  const [username, setUsername] = useState('')
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [manualLink, setManualLink] = useState(null)
  const [invitePreview, setInvitePreview] = useState(null)

  useEffect(() => {
    if (!inviteToken) return
    let active = true
    callGroupFunction('preview_group_invite_link', { p_token: inviteToken })
      .then(rows => {
        if (active) setInvitePreview(rows[0] || false)
      })
      .catch(() => {
        if (active) setInvitePreview(false)
      })
    return () => { active = false }
  }, [inviteToken])


  useEffect(() => {
    let active = true
    async function load() {
      try {
        const [groups, invites, ownedInvites] = await Promise.all([
          callGroupFunction('my_shared_groups'),
          groupId ? Promise.resolve([]) : callGroupFunction('my_group_invitations'),
          groupId ? callGroupFunction('list_owned_group_invitations', { p_group_id: groupId }) : Promise.resolve(null),
        ])
        if (active) setData({ groups, invites, ownedInvites })
      } catch {
        if (active) setError('Could not load group sharing.')
      }
    }
    load()
    return () => { active = false }
  }, [groupId, version])

  async function run(action) {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action()
    } catch (failure) {
      setError(failure.code === 'P0001' ? failure.message : 'Could not confirm the group invitation action.')
    } finally {
      setBusy(false)
    }
  }

  function send(event) {
    event.preventDefault()
    run(async () => {
      await callGroupFunction('invite_to_owned_group', { p_group_id: groupId, p_username: username })
      setUsername('')
      setMessage('Invitation sent.')
      setVersion(current => current + 1)
    })
  }

  function respond(id, accept) {
    run(async () => {
      await callGroupFunction('respond_to_group_invitation', { p_invitation_id: id, p_accept: accept })
      setData(current => ({ ...current, invites: current.invites.filter(invite => invite.id !== id) }))
      setMessage(accept ? 'You joined the group.' : 'Invitation declined.')
      setVersion(current => current + 1)
    })
  }

  function copyLink(existingToken) {
    run(async () => {
      const token = existingToken || await callGroupFunction('create_group_invite_link', { p_group_id: groupId })
      if (!existingToken) setVersion(current => current + 1)
      const url = new URL(window.location.pathname, window.location.origin)
      url.searchParams.set('groupInvite', token)
      setManualLink(null)
      try {
        await navigator.clipboard.writeText(url.href)
        setMessage('Invite link copied.')
      } catch {
        setManualLink({ token, url: url.href })
        setMessage('Select the link below to copy it.')
      }
    })
  }

  function cancelInvite(invite) {
    if (busy || !window.confirm(`Cancel the invitation to @${invite.username}?`)) return
    run(async () => {
      await callGroupFunction('cancel_owned_group_invitation', { p_group_id: groupId, p_invitation_id: invite.id })
      setMessage('Invitation canceled.')
      setVersion(current => current + 1)
    })
  }

  function revokeLink(token) {
    if (busy || !window.confirm('Revoke this invite link? Anyone with the link will lose the ability to join with it.')) return
    run(async () => {
      await callGroupFunction('revoke_owned_group_invite_link', { p_group_id: groupId, p_token: token })
      setManualLink(current => current?.token === token ? null : current)
      setMessage('Invite link revoked.')
      setVersion(current => current + 1)
    })
  }

  function joinFromLink() {
    run(async () => {
      await callGroupFunction('join_group_from_invite_link', { p_token: inviteToken })
      onDismissInvite()
      setMessage('You joined the group.')
      setVersion(current => current + 1)
    })
  }

  function leaveGroup(group) {
    if (busy || !window.confirm(`Leave "${group.name}"?`)) return
    run(async () => {
      const { error } = await supabase.from('group_members').delete()
        .eq('group_id', group.id).eq('member_user_id', userId).select('id').single()
      if (error) throw error
      setData(current => ({ ...current, groups: current.groups.filter(item => item.id !== group.id) }))
      setMessage('You left the group.')
      setVersion(current => current + 1)
    })
  }

  function removeMember(member) {
    if (busy || !window.confirm(`Remove @${member} from this group?`)) return
    run(async () => {
      await callGroupFunction('remove_shared_group_member', { p_group_id: groupId, p_username: member })
      setData(current => ({
        ...current,
        groups: current.groups.map(group => group.id === groupId
          ? { ...group, members: group.members.filter(name => name !== member) }
          : group),
      }))
      setMessage('Member removed.')
      setVersion(current => current + 1)
    })
  }

  const members = data?.groups.find(group => group.id === groupId)?.members || []
  const shared = data?.groups.filter(group => !group.is_owner) || []

  return (
    <section className="friend-request-panel settings-section">
      <div className="settings-section-heading"><h2>{groupId ? 'Share group' : 'Shared groups'}</h2></div>
      {groupId ? (
        <>
          <form className="friend-controls" onSubmit={send}>
            <input
              aria-label="Username to invite"
              placeholder="Enter their username"
              value={username}
              onChange={event => setUsername(event.target.value)}
              maxLength={20}
              autoCapitalize="none"
              required
            />
            <button type="submit" className="add-button" disabled={busy || !username.trim()}>Send invitation</button>
          </form>
          <div className="friend-request-row">
            <button type="button" className="profile-edit-button" disabled={busy} onClick={() => copyLink()}>
              Create and copy invite link
            </button>
            <span>Single use · expires in 7 days</span>
          </div>
          {manualLink && (
            <div className="friend-controls">
              <input type="text" aria-label="Group invite link" readOnly value={manualLink.url}
                onFocus={event => event.target.select()} />
            </div>
          )}
          {data?.ownedInvites && (
            <div>
              <h3>Pending invitations</h3>
              {!data.ownedInvites.pending.length && <p>No pending username invitations.</p>}
              {data.ownedInvites.pending.map(invite => (
                <div className="friend-request-row" key={invite.id}>
                  <span>@{invite.username}</span>
                  <button type="button" className="profile-remove-button" disabled={busy}
                    onClick={() => cancelInvite(invite)}>Cancel invitation</button>
                </div>
              ))}
              <h3>Unused invite links</h3>
              {!data.ownedInvites.links.length && <p>No unused links.</p>}
              {data.ownedInvites.links.map(({ token, expires_at }) => (
                <div className="friend-request-row" key={token}>
                  <span>Expires {new Date(expires_at).toLocaleString()}</span>
                  <div className="friend-request-actions">
                    <button type="button" className="profile-edit-button" disabled={busy}
                      onClick={() => copyLink(token)}>Copy link</button>
                    <button type="button" className="profile-remove-button" disabled={busy}
                      onClick={() => revokeLink(token)}>Revoke link</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {members.length > 0 && (
            <div>
              <h3>Joined members</h3>
              {members.map(member => (
                <div className="friend-request-row" key={member}>
                  <span>@{member}</span>
                  <button type="button" className="profile-remove-button" disabled={busy}
                    aria-label={`Remove @${member}`} onClick={() => removeMember(member)}>Remove</button>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          {inviteToken && (
            <div className="friend-request-row">
              <span>{invitePreview
                ? `Join ${invitePreview.group_name}, hosted by @${invitePreview.owner_username}?`
                : invitePreview === false ? 'This invite link is unavailable.' : 'Checking the invite link…'}</span>
              <div className="friend-request-actions">
                <button type="button" className="profile-remove-button" disabled={busy} onClick={onDismissInvite}>Dismiss</button>
                {invitePreview && (
                  <button type="button" className="profile-edit-button" disabled={busy} onClick={joinFromLink}>Join group</button>
                )}
              </div>
            </div>
          )}
          {data?.invites.map(invite => (
            <div className="friend-request-row" key={invite.id}>
              <span>{invite.group_name} · invited by @{invite.owner_username}</span>
              <div className="friend-request-actions">
                <button type="button" className="profile-edit-button" disabled={busy} onClick={() => respond(invite.id, true)}>Join</button>
                <button type="button" className="profile-remove-button" disabled={busy} onClick={() => respond(invite.id, false)}>Decline</button>
              </div>
            </div>
          ))}
          {shared.map(group => (
            <div className="friend-request-row" key={group.id}>
              <div>
                <h3>{group.name}</h3>
                {group.description && <p>{group.description}</p>}
                <p>Owner @{group.owner_username} · Members {group.members.map(name => '@' + name).join(', ')}</p>
              </div>
              <button type="button" className="profile-remove-button" disabled={busy}
                onClick={() => leaveGroup(group)}>Leave group</button>
            </div>
          ))}
          {!inviteToken && data && !data.invites.length && !shared.length && <p>No shared groups or pending invitations.</p>}
          <div>
            <button type="button" className="profile-edit-button" disabled={busy} onClick={() => {
              setError('')
              setVersion(current => current + 1)
            }}>Refresh groups</button>
          </div>
        </>
      )}
      {error && <p className="profile-error" role="alert">{error}</p>}
      {message && <p className="profile-message" role="status">{message}</p>}
    </section>
  )
}
