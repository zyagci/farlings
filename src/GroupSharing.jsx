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
    function refresh() { if (!document.hidden) load() }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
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
  const incoming = data?.invites || []
  const pending = data?.ownedInvites?.pending || []
  const unusedLinks = data?.ownedInvites?.links || []

  function refresh() {
    setError('')
    setVersion(current => current + 1)
  }

  return (
    <section className="group-sharing">
      <header className="group-sharing-header">
        <h2>{groupId ? 'Share group' : 'Shared groups'}</h2>
        <button type="button" className="group-sharing-text-button" disabled={busy}
          onClick={refresh}>Refresh</button>
      </header>

      {groupId ? (
        <>
          <div className="group-sharing-composer">
            <form className="group-sharing-form" onSubmit={send}>
              <label htmlFor="group-invite-username">Invite by username</label>
              <div className="group-sharing-form-controls">
                <input id="group-invite-username" placeholder="Enter a username"
                  value={username} onChange={event => setUsername(event.target.value)}
                  maxLength={20} autoCapitalize="none" required />
                <button type="submit" className="add-button" disabled={busy || !username.trim()}>Send invite</button>
              </div>
            </form>
            <div className="group-sharing-link-option">
              <div>
                <h3>Invite link</h3>
                <p>Single use · expires in 7 days</p>
              </div>
              <button type="button" className="profile-edit-button" disabled={busy}
                onClick={() => copyLink()}>Create and copy</button>
            </div>
          </div>

          {manualLink && (
            <label className="group-sharing-manual-link">
              Copy this link
              <input type="text" readOnly value={manualLink.url} onFocus={event => event.target.select()} />
            </label>
          )}

          {data?.ownedInvites && (pending.length > 0 || unusedLinks.length > 0) && (
            <details className="group-sharing-details">
              <summary>
                <span>Manage invitations</span>
                <span className="group-sharing-meta">
                  {pending.length} pending · {unusedLinks.length} unused {unusedLinks.length === 1 ? 'link' : 'links'}
                </span>
              </summary>
              {pending.length > 0 && (
                <div className="group-sharing-list">
                  <h3>Pending invitations</h3>
                  {pending.map(invite => (
                    <div className="group-sharing-row" key={invite.id}>
                      <strong>@{invite.username}</strong>
                      <button type="button" className="group-sharing-text-button is-danger" disabled={busy}
                        aria-label={`Cancel invitation to @${invite.username}`}
                        onClick={() => cancelInvite(invite)}>Cancel invite</button>
                    </div>
                  ))}
                </div>
              )}
              {unusedLinks.length > 0 && (
                <div className="group-sharing-list">
                  <h3>Unused links</h3>
                  {unusedLinks.map(({ token, expires_at }) => (
                    <div className="group-sharing-row" key={token}>
                      <span className="group-sharing-meta">Expires {new Date(expires_at).toLocaleString()}</span>
                      <div className="group-sharing-actions">
                        <button type="button" className="group-sharing-text-button" disabled={busy}
                          onClick={() => copyLink(token)}>Copy</button>
                        <button type="button" className="group-sharing-text-button is-danger" disabled={busy}
                          onClick={() => revokeLink(token)}>Revoke</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </details>
          )}

          {members.length > 0 && (
            <div className="group-sharing-list">
              <h3>Joined members</h3>
              {members.map(member => (
                <div className="group-sharing-row" key={member}>
                  <strong>@{member}</strong>
                  <button type="button" className="group-sharing-text-button is-danger" disabled={busy}
                    aria-label={`Remove @${member}`} onClick={() => removeMember(member)}>Remove</button>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          {(inviteToken || incoming.length > 0) && (
            <div className="group-sharing-list incoming-invitations">
              <h3>Invitations for you</h3>
              {inviteToken && (
                <div className="group-sharing-row">
                  <div>
                    <strong>{invitePreview ? invitePreview.group_name : 'Group invite link'}</strong>
                    <p>{invitePreview
                      ? `Invited by @${invitePreview.owner_username}`
                      : invitePreview === false ? 'This invite link is unavailable.' : 'Checking the link…'}</p>
                  </div>
                  <div className="group-sharing-actions">
                    <button type="button" className="group-sharing-text-button" disabled={busy}
                      onClick={onDismissInvite}>Dismiss</button>
                    {invitePreview && (
                      <button type="button" className="add-button" disabled={busy} onClick={joinFromLink}>Join group</button>
                    )}
                  </div>
                </div>
              )}
              {incoming.map(invite => (
                <div className="group-sharing-row" key={invite.id}>
                  <div>
                    <strong>{invite.group_name}</strong>
                    <p>Invited by @{invite.owner_username}</p>
                  </div>
                  <div className="group-sharing-actions">
                    <button type="button" className="group-sharing-text-button" disabled={busy}
                      onClick={() => respond(invite.id, false)}>Decline</button>
                    <button type="button" className="add-button" disabled={busy}
                      onClick={() => respond(invite.id, true)}>Join group</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {shared.length > 0 && (
            <div className="group-sharing-list">
              {shared.map(group => (
                <div className="group-sharing-row" key={group.id}>
                  <div>
                    <strong>{group.name}</strong>
                    {group.description && <p>{group.description}</p>}
                    <p>Owned by @{group.owner_username}</p>
                    {group.members.length > 0 && <p>Members: {group.members.map(name => '@' + name).join(', ')}</p>}
                  </div>
                  <button type="button" className="group-sharing-text-button is-danger" disabled={busy}
                    onClick={() => leaveGroup(group)}>Leave group</button>
                </div>
              ))}
            </div>
          )}
          {!inviteToken && data && !incoming.length && !shared.length && (
            <p className="group-sharing-meta">You haven’t joined any shared groups yet.</p>
          )}
        </>
      )}
      {error && <p className="profile-error" role="alert">{error}</p>}
      {message && <p className="profile-message" role="status">{message}</p>}
    </section>
  )
}
