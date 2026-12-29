import {
  changeFriends, changeMemberships, deleteFriend, mapFriend, mapFriendDate, saveFriend, snapshot,
} from './friendChanges'
import { supabase } from './supabaseClient'
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { findFriendLocations } from './friendLocations'
import moment from 'moment-timezone'
import DashboardNavigation from './DashboardNavigation'
import MeetingPlanner from './MeetingPlanner'
import LegalLinks from './LegalLinks'
import { meetingFriendTimezone } from './meetingTimes'
import './App.css'
import './Dashboard.css'
import { matchesRecovery } from './appEntry'
import PasswordRecovery from './PasswordRecovery'
import Auth from './Auth'
import LandingPage from './LandingPage'
import { signedInHomeUrl } from './appEntry'
import GoogleProfileSetup from './GoogleProfileSetup'
import LocationSetup from './LocationSetup'
import { readAccountTimezone } from './accountTimezone'
import FriendRequests from './FriendRequests'
import GroupSharing from './GroupSharing'
import SharedGroupPage from './SharedGroupPage'
import GroupProfileSharing from './GroupProfileSharing'
import CountrySharing from './CountrySharing'
import FriendsMap from './FriendsMap'
import { friendMapMarkers } from './friendMapMarkers'
import TimezoneSharing from './TimezoneSharing'

function ConnectionIndicator({ label = 'Connected on farlings' }) {
  return (
    <span className="friend-connection" title={label} aria-label={label} role="img">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
      </svg>
    </span>
  )
}

const initialFriends = [
  {
    id: 1,
    name: 'You',
    city: 'Istanbul',
    country: 'Türkiye',
    timezone: 'Europe/Istanbul',
    color: '#B98568',
    isYou: true,
    notes: '',
  },
]

const brightFriendColors = {
  '#D98560': '#FF956B', // Terracotta
  '#B98568': '#E6AA7D', // Clay
  '#82977C': '#B3DC91', // Sage
  '#7895B2': '#78C4FF', // Dusty blue
  '#A28AB5': '#CF9BFF', // Lavender
  '#C78391': '#FF8FAC', // Dusty rose
  '#78A99A': '#6CEAC6', // Seafoam
  '#B49A67': '#F4CD63', // Mustard
  '#C49A7A': '#F5D1AD', // Sand
  '#9B806B': '#C99B81', // Mocha
  '#A3A875': '#D6E47B', // Olive
  '#6F8990': '#69D6E7', // Slate teal
  '#C28DAD': '#F4A6D9', // Mauve
  '#D49B78': '#FFB991', // Peach
  '#8E9DBB': '#A6B2FF', // Periwinkle
  '#A68C78': '#D0B8AD', // Taupe
  '#B95762': '#FF7581', // Cranberry
  '#CA8032': '#FFAA42', // Amber
  '#729343': '#A8D958', // Fern
  '#39856C': '#4CD89B', // Jade
  '#3888A0': '#4CC5ED', // Lagoon
  '#546EAE': '#799AFF', // Denim
  '#7960A6': '#AB89FF', // Violet
  '#AD548D': '#F079C1', // Orchid
}

const friendColors = Object.keys(brightFriendColors)

const emptyDateForm = {
  title: '',
  date: '',
  time: '00:00',
  recurring: true,
  isBirthday: false,
}

const emptyForm = {
  name: '',
  city: '',
  country: '',
  timezone: '',
  color: '#D98560',
}

const emptyGroupForm = {
  name: '',
  description: '',
  memberIds: [],
}

function getOffsetMinutes(timezone, date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    timeZoneName: 'longOffset',
  }).formatToParts(date)

  const offset = parts.find(
    part => part.type === 'timeZoneName'
  )?.value

  if (!offset || offset === 'GMT') return 0

  const match = offset.match(/GMT([+-])(\d{2}):(\d{2})/)
  if (!match) return 0

  const minutes = Number(match[2]) * 60 + Number(match[3])
  return match[1] === '+' ? minutes : -minutes
}

function getZonedDateTime(year, month, day, hour, minute, timezone) {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute)
  const firstOffset = getOffsetMinutes(timezone, new Date(utcGuess))

  let result = new Date(utcGuess - firstOffset * 60000)

  const correctedOffset = getOffsetMinutes(timezone, result)

  if (correctedOffset !== firstOffset) {
    result = new Date(utcGuess - correctedOffset * 60000)
  }

  return result
}

function App({ initialMode }) {
  const [user, setUser] = useState(undefined)
  const [recoveryUser, setRecoveryUser] = useState(null)
  const [authMode, setAuthMode] = useState(initialMode)
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('farlings:theme') === 'dark')
  const [editingLocationFor, setEditingLocationFor] = useState(null)

  useLayoutEffect(() => {
    const theme = darkMode ? 'dark' : 'light'
    document.documentElement.dataset.theme = theme
    localStorage.setItem('farlings:theme', theme)
  }, [darkMode])

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        const nextUser = session?.user ?? null
        if (matchesRecovery && matchesRecovery(session)) setRecoveryUser(nextUser.id)
        if (nextUser) {
          const homeUrl = signedInHomeUrl(window.location.href)
          if (homeUrl) window.history.replaceState(window.history.state, '', homeUrl)
          setAuthMode(null)
        }
        setUser(nextUser)
      }
    )
    return () => subscription.unsubscribe()
  }, [])

  if (user === undefined) return <div className="auth-page" data-theme="dark">Loading farlings...</div>
  if (user && recoveryUser === user.id) {
    return (
      <div className="auth-page" data-theme="dark">
        <div className="auth-card">
          <header className="auth-heading"><h1>farlings</h1></header>
          <PasswordRecovery user={user} onDone={() => setRecoveryUser(null)} />
        </div>
      </div>
    )
  }
  if (!user) {
    return authMode
      ? <Auth initialMode={authMode} />
      : <LandingPage />
  }

  const editing = editingLocationFor === user.id
  const content = editing || user.user_metadata?.location_setup_pending === true ? (
    <LocationSetup
      key={user.id}
      user={user}
      editing={editing}
      onDone={updatedUser => {
        setUser(updatedUser)
        setEditingLocationFor(null)
      }}
    />
  ) : (
    <Account key={user.id} user={user} onEditLocation={() => setEditingLocationFor(user.id)}
      darkMode={darkMode} toggleDarkMode={() => setDarkMode(current => !current)} />
  )

  const googleUser = user.app_metadata?.provider === 'google' || user.app_metadata?.providers?.includes('google')
  const emailProfilePending = user.user_metadata?.profile_setup_pending === true
  return googleUser || emailProfilePending
    ? <GoogleProfileSetup key={user.id} user={user} emailProfilePending={emailProfilePending}>{content}</GoogleProfileSetup>
    : content
}

function UpcomingDateList({ dates, onSelect, displayColor, showEmptyHint = false }) {
  if (!dates.length) {
    return (
      <div className="upcoming-empty">
        {showEmptyHint ? (
          <><h3>Nothing coming up just yet.</h3><p>Add birthdays and important dates from a friend’s profile and they will appear here.</p></>
        ) : 'Nothing coming up just yet.'}
      </div>
    )
  }

  return (
    <ul className="dashboard-calendar-list">
      {dates.map(date => (
        <li key={`${date.friendId}-${date.id}`}>
          <button type="button" className="dashboard-calendar-row" aria-haspopup="dialog" onClick={() => onSelect(date)}>
            <span className="dashboard-calendar-date">
              <span>{date.nextDate.toLocaleDateString('en-US', { month: 'short' })}</span>
              <strong>{date.nextDate.toLocaleDateString('en-US', { day: 'numeric' })}</strong>
            </span>
            <span className="dashboard-calendar-event">
              <strong>{date.title}</strong>
              <span><i aria-hidden="true" style={{ backgroundColor: displayColor(date.friendColor) }} />{date.friendName}</span>
            </span>
            <span className="dashboard-calendar-countdown">
              {date.daysUntil === 0 ? 'Today!' : date.daysUntil === 1 ? 'Tomorrow' : `In ${date.daysUntil} days`}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function Account({ user, onEditLocation, darkMode, toggleDarkMode }) {
  const userId = user.id
  function displayFriendColor(color) {
    if (!darkMode || !color) return color
    return brightFriendColors[color.toUpperCase()] ?? `color-mix(in srgb, ${color}, white 35%)`
  }

  const storageKey = 'farlings:' + userId + ':'
  const [currentTime, setCurrentTime] = useState(new Date())
  const [dataLoading, setDataLoading] = useState(true)
  const [dataError, setDataError] = useState('')
  const [storedFriends, setFriends] = useState(initialFriends)
  const [sharedGroups, setSharedGroups] = useState([])
  const [groupFilter, setGroupFilter] = useState('All')
  const [sharingVersion, setSharingVersion] = useState(0)
  const [sharingError, setSharingError] = useState(false)
  const joinedInvite = useRef(null)
  const [groupFriendStatuses, setGroupFriendStatuses] = useState({})
  const [groupStatusError, setGroupStatusError] = useState('')
  const [friendByAccount, setFriendByAccount] = useState({})
  const [linkedFriendIds, setLinkedFriendIds] = useState(() => new Set())
  const [sharedFriendDetails, setSharedFriendDetails] = useState({})
  const [friendDetailsVersion, setFriendDetailsVersion] = useState(0)
  const friends = storedFriends.map(friend => {
    if (friend.isYou) {
      const metadata = user.user_metadata
      const timezone = readAccountTimezone(user)
      const hasAccountLocation = Boolean(metadata?.account_city)
      const setupSkipped = metadata?.location_setup_pending === false && !hasAccountLocation
      if (hasAccountLocation || setupSkipped || timezone) {
        return {
          ...friend,
          city: hasAccountLocation ? metadata.account_city : setupSkipped ? 'City not set' : friend.city,
          country: hasAccountLocation ? metadata.account_country || '' : setupSkipped ? '' : friend.country,
          timezone: timezone || friend.timezone,
        }
      }
    }
    const shared = sharedFriendDetails[friend.id]
    if (!shared) return friend
    return {
      ...friend,
      timezone: shared.timezone ?? friend.timezone,
      city: shared.country && shared.country !== friend.country ? '' : friend.city,
      country: shared.country ?? friend.country,
    }
  })
  const accountMapCity = user.user_metadata?.account_city
  const accountMapCountry = user.user_metadata?.account_country
  const accountMapTimezone = readAccountTimezone(user)
  const mapMarkers = useMemo(() => friendMapMarkers(storedFriends.map(friend => {
    const country = sharedFriendDetails[friend.id]?.country
    return country && country !== friend.country ? { ...friend, city: '', country } : friend
  }), {
    city: accountMapCity,
    country: accountMapCountry,
    timezone: accountMapTimezone,
  }), [storedFriends, sharedFriendDetails, accountMapCity, accountMapCountry, accountMapTimezone])
  const ownTimezone = friends.find(friend => friend.isYou)?.timezone ?? initialFriends[0].timezone
  const [groups, setGroups] = useState([])
  const [selectedDate, setSelectedDate] = useState(null)
  const [loaded, setLoaded] = useState(null)
  const draftKey = storageKey + 'draft'

  async function handleProfileSave() {
  setProfileError('')
  setProfileMessage('')

  const cleanName = profileName.trim()
  const cleanUsername = profileUsername.trim().toLowerCase()

  if (!cleanName) {
    setProfileError('Please enter a display name.')
    return
  }

  if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
    setProfileError('Username must be 3–20 characters and use only letters, numbers, or underscores.')
    return
  }

  setProfileSaving(true)

  try {
    if (cleanUsername !== userProfile.username) {
      const { data: isAvailable, error: usernameError } = await supabase
        .rpc('is_username_available', {
          candidate_username: cleanUsername,
        })

      if (usernameError) throw usernameError

      if (!isAvailable) {
        throw new Error('That username is already taken. Try another one!')
      }
    }

    const { error } = await supabase
      .from('profiles')
      .update({
        display_name: cleanName,
        username: cleanUsername,
      })
      .eq('id', userId)

    if (error) throw error

    setUserProfile({
      display_name: cleanName,
      username: cleanUsername,
    })
    setProfileName(cleanName)
    setProfileUsername(cleanUsername)
    setProfileMessage('Profile updated!')
  } catch (err) {
    if (err.code === '23505') {
      setProfileError('That username is already taken. Try another one!')
    } else {
      setProfileError(err.message)
    }
  } finally {
    setProfileSaving(false)
  }
}
  const [userProfile, setUserProfile] = useState(null)
  const [profileName, setProfileName] = useState('')
  const [profileUsername, setProfileUsername] = useState('')
  const [profileMessage, setProfileMessage] = useState('')
  const [profileError, setProfileError] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  async function handleSignOut() {
    if (signingOut || profileSaving || friendBusy) return
    setSignOutError('')
    setSigningOut(true)

    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) throw error
    } catch {
      setSignOutError('Could not sign out. Please try again.')
    } finally {
      setSigningOut(false)
    }
  }


  useEffect(() => {
    let controller

    async function refreshFriendDetails() {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      let { data, error } = await supabase.rpc('my_friends_shared_details').abortSignal(signal)
      if (!signal.aborted && error?.code === 'PGRST202') {
        ({ data, error } = await supabase.rpc('my_friends_shared_timezones').abortSignal(signal))
      }
      if (signal.aborted) return
      setSharedFriendDetails(error ? {} : Object.fromEntries(
        data.map(row => [row.friend_row_id, row])
      ))
    }

    refreshFriendDetails()
    window.addEventListener('focus', refreshFriendDetails)
    return () => {
      controller?.abort()
      window.removeEventListener('focus', refreshFriendDetails)
    }
  }, [userId, friendDetailsVersion])

  // The old clockthatgang friends/groups have no owner. Never infer one
  // from the current login or write account data back to those keys.
  useEffect(() => {
    let cancelled = false

    async function loadProfile() {
      const { data, error } = await supabase
        .from('profiles')
        .select('username, display_name')
        .eq('id', userId)
        .single()

      if (error) {
        console.error('Could not load profile:', error)
        return
      }

      if (cancelled) return
      setUserProfile(data)
      setProfileName(data.display_name)
      setProfileUsername(data.username)
    }

    loadProfile()
    return () => { cancelled = true }
  }, [userId])

  useEffect(() => {
    let cancelled = false

    async function loadUserData() {
      try {
        const { data: savedFriends, error: friendsError } = await supabase
          .from('friends')
          .select(`
            id,
            legacy_id,
            friend_id,
            name,
            city,
            country,
            timezone,
            color,
            is_favorite,
            friend_notes(content),
            friend_dates(id, legacy_id, title, date, time, recurring, is_birthday)
          `)
          .eq('owner_id', userId)
          .eq('friend_notes.owner_id', userId)
          .eq('friend_dates.owner_id', userId)
          .order('created_at', { ascending: true })

        if (cancelled) return
        if (friendsError) throw friendsError

        const loadedFriends = savedFriends.map(mapFriend)

        const { data: savedGroups, error: groupsError } = await supabase
          .from('groups')
          .select(`
            id,
            legacy_id,
            name,
            description,
            group_members(friend_id, member_user_id)
          `)
          .eq('owner_id', userId)

        if (cancelled) return
        if (groupsError) throw groupsError

        setFriendByAccount(Object.fromEntries(savedFriends.filter(f => f.friend_id).map(f => [f.friend_id, f.id])))
        setLinkedFriendIds(new Set(savedFriends.filter(friend => friend.friend_id).map(friend => friend.id)))
        const loadedGroups = savedGroups.map(group => ({
          id: group.id,
          legacyId: group.legacy_id,
          name: group.name,
          description: group.description,
          memberIds: (group.group_members || []).map(member =>
            member.member_user_id === userId
              ? initialFriends[0].id
              : member.friend_id
          ).filter(Boolean),
        }))

        const remote = { friends: [...initialFriends, ...loadedFriends], groups: loadedGroups }
        const baseline = snapshot(remote)
        const rawDraft = localStorage.getItem(draftKey)
        let draft = rawDraft && JSON.parse(rawDraft)
        // Keep conflicting edits recoverable without hiding newer server data.
        if (draft && snapshot(JSON.parse(draft.baseline)) !== baseline) {
          localStorage.setItem(draftKey + ':backup:' + crypto.randomUUID(), rawDraft)
          localStorage.removeItem(draftKey)
          draft = null
        }
        const data = draft ?? remote
        setLoaded({ baseline, data, previous: draft?.baseline })
        setFriends(data.friends)
        setGroups(data.groups)
      } catch (error) {
        if (cancelled) return
        console.error('Could not load your data:', error)
        setDataError('We could not load your data. Please refresh and try again.')
      } finally {
        if (!cancelled) setDataLoading(false)
      }
    }

    loadUserData()
    return () => { cancelled = true }
  }, [userId, draftKey])

  useEffect(() => {
    if (!loaded || (storedFriends === loaded.data?.friends && groups === loaded.data?.groups)) return
    const { baseline } = loaded
    if (snapshot({ friends: storedFriends, groups }) === baseline) {
      const stored = JSON.parse(localStorage.getItem(draftKey))
      if (stored && (stored.baseline === baseline || stored.baseline === loaded.previous)) {
        localStorage.removeItem(draftKey)
      }
      return
    }
    localStorage.setItem(draftKey, JSON.stringify({ baseline, friends: storedFriends, groups }))
  }, [loaded, storedFriends, groups, draftKey])


  const [dateForm, setDateForm] = useState(emptyDateForm)

  const [groupInviteToken, setGroupInviteToken] = useState(() => {
    const token = new URLSearchParams(window.location.search).get('groupInvite') || ''
    return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token) ? token : ''
  })

  function clearGroupInvite() {
    const url = new URL(window.location.href)
    url.searchParams.delete('groupInvite')
    window.history.replaceState(window.history.state, '', url)
    setGroupInviteToken('')
  }

  const [activePage, setActivePage] = useState(() => {
    if (groupInviteToken) return 'groups'
    return sessionStorage.getItem(storageKey + 'active-page') || 'home'
})
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem(storageKey + 'sidebar-collapsed') === 'true')

  useEffect(() => {
    localStorage.setItem(storageKey + 'sidebar-collapsed', String(sidebarCollapsed))
  }, [storageKey, sidebarCollapsed])
  const [selectedFriendId, setSelectedFriendId] = useState(() => {
  const saved = sessionStorage.getItem(storageKey + 'selected-friend')
  return saved ? JSON.parse(saved) : null
})

const [selectedGroupId, setSelectedGroupId] = useState(() => {
  if (groupInviteToken) return null
  const saved = sessionStorage.getItem(storageKey + 'selected-group')
  return saved ? JSON.parse(saved) : null
})

  const [friendInvite, setFriendInvite] = useState(() => {
    return new URLSearchParams(window.location.search).get('friendInvite') || ''
  })
  const [isModalOpen, setIsModalOpen] = useState(Boolean(friendInvite))
  const [friendBusy, setFriendBusy] = useState(false)
  const [friendToRemove, setFriendToRemove] = useState(null)
  const [removeFriendError, setRemoveFriendError] = useState('')
  const removeFriendDialog = useRef(null)
  const keepFriendButton = useRef(null)
  const [showFriendRequests, setShowFriendRequests] = useState(Boolean(friendInvite))
  const [editingFriend, setEditingFriend] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const locationChoices = useMemo(
    () => form.timezone ? [] : findFriendLocations(form.city),
    [form.city, form.timezone]
  )
  const [formError, setFormError] = useState('')

  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false)
  const [editingGroup, setEditingGroup] = useState(null)
  const [newGroupId, setNewGroupId] = useState(null)
  const deleteGroupDialog = useRef(null)
  const [deleteGroupError, setDeleteGroupError] = useState('')
  const [groupError, setGroupError] = useState('')
  const [groupForm, setGroupForm] = useState(emptyGroupForm)

  const [searchQuery, setSearchQuery] = useState('')
  const [sortOrder, setSortOrder] = useState('default')

  const [timeFormat, setTimeFormat] = useState(() => {
  return localStorage.getItem(storageKey + 'time-format') || '24'
})
  const [dateFormat, setDateFormat] = useState(() => {
  return localStorage.getItem(storageKey + 'date-format') || 'day-first'
})
  

  const selectedFriend = friends.find(
    friend => friend.id === selectedFriendId
  )

  useEffect(() => {
    if (activePage !== 'groups') return
    let active = true
    async function refresh() {
      if (document.hidden) return
      const { data, error } = await supabase.rpc('my_shared_groups')
      if (!active) return
      setSharingError(Boolean(error))
      if (error) return
      setSharedGroups(data)
      const invite = joinedInvite.current
      if (invite) {
        const matches = data.filter(g => !g.is_owner && g.owner_username === invite.owner_username && g.name === invite.group_name)
        if (matches.length === 1) setSelectedGroupId(matches[0].id)
        joinedInvite.current = null
      }
    }
    refresh()
    const timer = setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [activePage, sharingVersion, userId])

  const sharedById = new Map(sharedGroups.map(group => [group.id, group]))
  const sharedGroup = sharedById.get(selectedGroupId)
  const visibleGroups = [...groups, ...sharedGroups.filter(group => !group.is_owner)]
    .filter(group => groupFilter === 'All' || sharedById.has(group.id) === (groupFilter === 'Shared'))

  const selectedGroup = groups.find(
    group => group.id === selectedGroupId
  )

  const unsavedDialog = useRef(null)
  const pendingAction = useRef(null)
  const profileDirty = activePage === 'settings' && userProfile &&
    (profileName !== userProfile.display_name || profileUsername !== userProfile.username)
  const friendDirty = isModalOpen && Object.keys(emptyForm).some(key =>
    form[key] !== (editingFriend || emptyForm)[key])
  const originalGroup = editingGroup || emptyGroupForm
  const groupDirty = isGroupModalOpen && (
    groupForm.name !== originalGroup.name ||
    groupForm.description !== (originalGroup.description || '') ||
    snapshot(groupForm.memberIds) !== snapshot(originalGroup.memberIds || [])
  )
  const savedNote = useMemo(() => {
    if (!loaded || typeof selectedFriendId !== 'string') return ''
    return JSON.parse(loaded.baseline).friends.find(friend => friend.id === selectedFriendId)?.notes || ''
  }, [loaded, selectedFriendId])
  const noteDirty = typeof selectedFriend?.id === 'string' && (selectedFriend.notes || '') !== savedNote
  const dateDirty = selectedFriend && Object.keys(emptyDateForm).some(key => dateForm[key] !== emptyDateForm[key])
  const unsaved = Boolean(profileDirty || friendDirty || groupDirty || noteDirty || dateDirty)

  useEffect(() => {
    if (!unsaved) return
    function warn(event) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  function checkChanges(action) {
    if (!unsaved) return action()
    if (profileSaving || friendBusy) return
    pendingAction.current = action
    unsavedDialog.current.showModal()
  }

  function keepEditing() {
    unsavedDialog.current.close()
    const reminder = document.querySelector('.dashboard-shell .save-reminder')
    reminder?.scrollIntoView({ block: 'center' })
    reminder?.parentElement.querySelector('button.save-button, button.profile-edit-button, .profile-save button')?.focus({ preventScroll: true })
  }

  function discardChanges() {
    const action = pendingAction.current
    unsavedDialog.current.close()
    if (profileDirty) {
      setProfileName(userProfile.display_name)
      setProfileUsername(userProfile.username)
      setProfileError('')
    }
    if (noteDirty) updateFriend(selectedFriend.id, { notes: savedNote })
    if (dateDirty) setDateForm(emptyDateForm)
    if (friendDirty) setForm(emptyForm)
    action?.()
  }

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date())
    }, 1000)

    return () => clearInterval(timer)
  }, [])

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [activePage, selectedFriendId, selectedGroupId])

  useEffect(() => {
    sessionStorage.setItem(storageKey + 'active-page', activePage)
  }, [storageKey, activePage])

  useEffect(() => {
    sessionStorage.setItem(
      storageKey + 'selected-friend',
      JSON.stringify(selectedFriendId)
    )
  }, [storageKey, selectedFriendId])

  useEffect(() => {
    sessionStorage.setItem(
      storageKey + 'selected-group',
      JSON.stringify(selectedGroupId)
    )
  }, [storageKey, selectedGroupId])

  useEffect(() => {
  localStorage.setItem(storageKey + 'time-format', timeFormat)
}, [storageKey, timeFormat])

  useEffect(() => {
  localStorage.setItem(storageKey + 'date-format', dateFormat)
}, [storageKey, dateFormat])

 function getTimezoneAbbr(timezone) {
  if (!timezone) return ''

  const offset = moment.tz(timezone).utcOffset()
  const hours = offset / 60

  if (hours === 0) return 'UTC+0'

  return `UTC${hours > 0 ? '+' : ''}${hours}`
}

function getLocalTime(timezone) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: timeFormat === '12',
  }).format(currentTime)
}
function renderCardTime(timezone) {
  const clock = getLocalTime(timezone)
  if (timeFormat !== '12') return clock
  const [digits, meridiem] = clock.trim().split(/\s+/)
  return <>{digits}{meridiem && <span className="dashboard-card-meridiem"> {meridiem.toUpperCase()}</span>}</>
}

  function getLocalDate(timezone) {
  const options = dateFormat === 'day-first'
    ? {
        day: 'numeric',
        month: 'short',
        weekday: 'short',
      }
    : {
        day: 'numeric',
        month: 'short',
        weekday: 'short',
      }

  return new Intl.DateTimeFormat(
    dateFormat === 'day-first' ? 'en-GB' : 'en-US',
    {
      timeZone: timezone,
      ...options,
    }
  ).format(currentTime)
}

  function getTimeDifference(timezone) {
    const friendOffset = getOffsetMinutes(timezone, currentTime)
    const yourOffset = getOffsetMinutes(ownTimezone, currentTime)
    const difference = friendOffset - yourOffset

    if (difference === 0) return 'Same time as you'

    const hours = Math.floor(Math.abs(difference) / 60)
    const minutes = Math.abs(difference) % 60
    const direction = difference > 0 ? 'ahead' : 'behind'

    let amount = ''

    if (hours > 0) amount += `${hours}h`
    if (minutes > 0) amount += `${hours > 0 ? ' ' : ''}${minutes}m`

    return `${amount} ${direction}`
  }

function getUpcomingDates() {
  const getDayNumber = (year, month, day) =>
    Date.UTC(year, month - 1, day) / 86400000

  return friends
    .flatMap(friend =>
      (friend.dates || []).map(date => {
        const [year, month, day] = date.date.split('-').map(Number)
        const isBirthday = date.isBirthday === true

        let nextDate
        let daysUntil
        let birthdayYear

        if (isBirthday) {
          const friendToday = Object.fromEntries(
            new Intl.DateTimeFormat('en-US', {
              timeZone: friend.timezone,
              year: 'numeric',
              month: 'numeric',
              day: 'numeric',
            }).formatToParts(currentTime).map(part => [
              part.type,
              Number(part.value),
            ])
          )

          birthdayYear = friendToday.year

          nextDate = getZonedDateTime(
            birthdayYear,
            month,
            day,
            0,
            0,
            friend.timezone
          )

          if (nextDate <= currentTime) {
            birthdayYear += 1
            nextDate = getZonedDateTime(
              birthdayYear,
              month,
              day,
              0,
              0,
              friend.timezone
            )
          }

          const todayNumber = getDayNumber(
            friendToday.year,
            friendToday.month,
            friendToday.day
          )

          daysUntil =
            getDayNumber(birthdayYear, month, day) - todayNumber
        } else {
          const today = new Date(
            currentTime.getFullYear(),
            currentTime.getMonth(),
            currentTime.getDate()
          )

          const [hours, minutes] = (date.time || '00:00')
            .split(':')
            .map(Number)

          if (date.recurring) {
            nextDate = new Date(
              currentTime.getFullYear(),
              month - 1,
              day,
              hours,
              minutes
            )

            if (nextDate <= currentTime) {
              nextDate = new Date(
                currentTime.getFullYear() + 1,
                month - 1,
                day,
                hours,
                minutes
              )
            }
          } else {
            nextDate = new Date(
              year,
              month - 1,
              day,
              hours,
              minutes
            )

            if (nextDate <= currentTime) return null
          }

          daysUntil =
            Math.round(nextDate.setHours(0, 0, 0, 0) / 86400000) -
            Math.round(today.getTime() / 86400000)
        }

        return {
          ...date,
          friendId: friend.id,
          friendName: friend.name,
          friendColor: friend.color,
          nextDate,
          daysUntil,
          turningAge: isBirthday ? birthdayYear - year : undefined,
          timezone: isBirthday ? friend.timezone : undefined,
        }
      })
    )
    .filter(Boolean)
    .sort((a, b) => a.nextDate - b.nextDate)
}

  function getCountdownParts(date) {
  const difference = Math.max(
    0,
    date.getTime() - currentTime.getTime()
  )

  const totalSeconds = Math.floor(difference / 1000)

  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  }
}
  function selectFriendLocation(location) {
    setForm(current => ({
      ...current,
      city: location.city,
      country: location.country,
      timezone: location.timezone,
    }))
    setFormError('')
  }

  function openAddModal() {
    if (friendBusy) return
    setEditingFriend(null)
    setForm(emptyForm)
    setFormError('')
    setIsModalOpen(true)
  }

  function openEditModal(friend) {
    if (friend.isYou && (user.user_metadata?.account_city || user.user_metadata?.location_setup_pending === false)) {
      onEditLocation()
      return
    }
    friend = storedFriends.find(item => item.id === friend.id) ?? friend
    setEditingFriend(friend)
    setForm({
      name: friend.name,
      city: friend.city,
      country: friend.country,
      timezone: friend.timezone,
      color: friend.color,
    })
    setFormError('')
    setIsModalOpen(true)
  }

  function clearFriendInvite() {
    if (!friendInvite) return
    const url = new URL(window.location.href)
    url.searchParams.delete('friendInvite')
    window.history.replaceState(window.history.state, '', url)
    setFriendInvite('')
  }

  function closeModal() {
    clearFriendInvite()
    setShowFriendRequests(false)
    setIsModalOpen(false)
    setEditingFriend(null)
    setForm(emptyForm)
    setFormError('')
  }

  function applyFriendChange(id, saved) {
    if (!saved) setFriendByAccount(current => Object.fromEntries(Object.entries(current).filter(([, rowId]) => rowId !== id)))
    setFriends(current => changeFriends(current, id, saved))
    setGroups(current => changeMemberships(current, id, saved))
    if (id != null) {
      setSelectedFriendId(current => current === id ? saved?.id ?? null : current)
    }
    setLoaded(current => {
      const remote = JSON.parse(current.baseline)
      return {
        previous: current.baseline,
        baseline: snapshot({
          friends: changeFriends(remote.friends, id, saved),
          groups: changeMemberships(remote.groups, id, saved),
        }),
      }
    })
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (friendBusy) return
    setFormError('')

    const location = !form.timezone && locationChoices.length === 1 ? locationChoices[0] : form
    if (!location.timezone && form.city.trim()) {
      setFormError(locationChoices.length
        ? 'Choose a matching city or state to set the time zone.'
        : 'No matching city or state. Try a different spelling or add the state after the city.')
      return
    }

    const cleanedForm = {
      name: form.name.trim(),
      city: location.city.trim(),
      country: location.country.trim(),
      timezone: location.timezone.trim(),
      color: form.color,
    }

    if (
      !cleanedForm.name ||
      !cleanedForm.city ||
      !cleanedForm.country ||
      !cleanedForm.timezone
    ) {
      setFormError('Please fill in all the fields.')
      return
    }

    try {
      new Intl.DateTimeFormat('en-US', {
        timeZone: cleanedForm.timezone,
      }).format(new Date())
    } catch {
      setFormError('That timezone was not recognised.')
      return
    }

    if (editingFriend?.isYou) {
      // The self clock has no friends row.
      updateFriend(editingFriend.id, cleanedForm)
      setSelectedFriendId(null)
      closeModal()
      return
    }

    setFriendBusy(true)
    try {
      const saved = await saveFriend(supabase, userId, editingFriend, cleanedForm)
      applyFriendChange(editingFriend?.id, saved)
      if (editingFriend) setSelectedFriendId(null)
      closeModal()
    } catch {
      setFormError('Could not confirm the save. Refresh to check before retrying.')
    } finally {
      setFriendBusy(false)
    }
  }

  function openRemoveFriendDialog(friend) {
    if (friendBusy || friend.isYou) return
    setFriendToRemove(friend)
    setRemoveFriendError('')
    removeFriendDialog.current.showModal()
    keepFriendButton.current.focus()
  }

  async function confirmRemoveFriend() {
    if (friendBusy || !friendToRemove) return
    setFriendBusy(true)
    setRemoveFriendError('')
    try {
      await deleteFriend(supabase, userId, friendToRemove.id)
      removeFriendDialog.current.close()
      applyFriendChange(friendToRemove.id, null)
      openFriends()
    } catch {
      setRemoveFriendError('Could not confirm removal. Refresh to check before trying again.')
      keepFriendButton.current.focus()
    } finally {
      setFriendBusy(false)
    }
  }

  async function toggleFavorite(friend) {
    if (friendBusy || friend.isYou) return
    const isFavorite = !friend.isFavorite

    // Friends created before Supabase editing may still exist only in the draft.
    if (typeof friend.id !== 'string') {
      updateFriend(friend.id, { isFavorite })
      return
    }

    setFriendBusy(true)
    try {
      const saved = await saveFriend(supabase, userId, friend, { is_favorite: isFavorite })
      updateFriend(friend.id, { isFavorite: saved.isFavorite })
      updateSavedFriend(friend.id, { isFavorite: saved.isFavorite })
    } catch {
      window.alert('Could not confirm the favorite change. Refresh to check before retrying.')
    } finally {
      setFriendBusy(false)
    }
  }

  function updateSavedFriend(id, updates) {
    setLoaded(current => {
      const remote = JSON.parse(current.baseline)
      return {
        ...current,
        previous: current.baseline,
        baseline: snapshot({
          ...remote,
          friends: remote.friends.map(friend =>
            friend.id === id ? { ...friend, ...updates } : friend
          ),
        }),
      }
    })
  }

  async function savePrivateNote(friend) {
    if (friendBusy || typeof friend.id !== 'string') return
    const notes = friend.notes || ''
    setFriendBusy(true)
    try {
      const { error } = await supabase.from('friend_notes').upsert({
        owner_id: userId,
        friend_id: friend.id,
        content: notes,
      }, { onConflict: 'owner_id,friend_id' })
      if (error) throw error
      updateSavedFriend(friend.id, { notes })
    } catch {
      window.alert('Could not confirm the note was saved. Your draft is still on this device.')
    } finally {
      setFriendBusy(false)
    }
  }

  function updateFriend(friendId, updates) {
    setFriends(current =>
      current.map(friend =>
        friend.id === friendId
          ? { ...friend, ...updates }
          : friend
      )
    )
  }

  async function addFriendDate(friendId) {
    if (friendBusy || !dateForm.title.trim() || !dateForm.date) return

    const details = {
      title: dateForm.title.trim(),
      date: dateForm.date,
      time: dateForm.time || null,
      recurring: dateForm.recurring,
      isBirthday: dateForm.isBirthday,
    }

    setFriendBusy(true)
    try {
      let newDate
      if (typeof friendId === 'string') {
        const { data, error } = await supabase.from('friend_dates').insert({
          owner_id: userId,
          friend_id: friendId,
          title: details.title,
          date: details.date,
          time: details.time,
          recurring: details.recurring,
          is_birthday: details.isBirthday,
        }).select('id, legacy_id, title, date, time, recurring, is_birthday').single()
        if (error) throw error
        newDate = mapFriendDate(data)
        updateSavedFriend(friendId, { dates: [...getSavedDates(friendId), newDate] })
      } else {
        newDate = { id: crypto.randomUUID(), ...details }
      }

      updateFriend(friendId, { dates: [...(selectedFriend.dates || []), newDate] })
      setDateForm(current => current === dateForm ? emptyDateForm : current)
    } catch {
      window.alert('Could not confirm the date was added. Refresh to check before retrying.')
    } finally {
      setFriendBusy(false)
    }
  }

  function getSavedDates(friendId) {
    return JSON.parse(loaded.baseline).friends.find(friend => friend.id === friendId)?.dates || []
  }

  async function removeFriendDate(friendId, dateId) {
    if (friendBusy) return
    const savedDates = getSavedDates(friendId)
    const isSaved = savedDates.some(date => date.id === dateId)
    if (isSaved && !window.confirm('Permanently remove this important date?')) return

    setFriendBusy(true)
    try {
      if (isSaved) {
        const { error } = await supabase.from('friend_dates').delete()
          .eq('owner_id', userId).eq('friend_id', friendId).eq('id', dateId)
          .select('id').single()
        if (error) throw error
        updateSavedFriend(friendId, { dates: savedDates.filter(date => date.id !== dateId) })
      }
      updateFriend(friendId, {
        dates: (selectedFriend.dates || []).filter(date => date.id !== dateId),
      })
      setSelectedDate(current => current?.id === dateId ? null : current)
    } catch {
      window.alert('Could not confirm the date was removed. Refresh to check before retrying.')
    } finally {
      setFriendBusy(false)
    }
  }

  // GROUP FUNCTIONS

  function openCreateGroup() {
    if (friendBusy) return
    setNewGroupId(crypto.randomUUID())
    setGroupError('')
    setEditingGroup(null)
    setGroupForm(emptyGroupForm)
    setIsGroupModalOpen(true)
  }

  function openEditGroup(group) {
    if (friendBusy) return
    setNewGroupId(typeof group.id === 'string' ? null : crypto.randomUUID())
    setGroupError('')
    setEditingGroup(group)
    setGroupForm({
      name: group.name,
      description: group.description || '',
      memberIds: group.memberIds || [],
    })
    setIsGroupModalOpen(true)
  }

  function closeGroupModal() {
    setIsGroupModalOpen(false)
    setEditingGroup(null)
    setGroupForm(emptyGroupForm)
  }

  function toggleGroupMember(friendId) {
    setGroupForm(current => ({
      ...current,
      memberIds: current.memberIds.includes(friendId)
        ? current.memberIds.filter(id => id !== friendId)
        : [...current.memberIds, friendId],
    }))
  }

  function applyGroupChange(previousId, saved, remoteGroup = saved) {
    function changeGroups(items, replacement) {
      if (!replacement) return items.filter(group => group.id !== previousId)
      if (!items.some(group => group.id === previousId)) return [...items, replacement]
      return items.map(group => group.id === previousId ? replacement : group)
    }

    setGroups(current => changeGroups(current, saved))
    setSelectedGroupId(current => current != null && current === previousId
      ? saved?.id ?? null : current)
    setLoaded(current => {
      const remote = JSON.parse(current.baseline)
      return {
        previous: current.baseline,
        baseline: snapshot({ ...remote, groups: changeGroups(remote.groups, remoteGroup) }),
      }
    })
  }

  async function saveGroup(event) {
    event.preventDefault()
    const name = groupForm.name.trim()
    if (friendBusy || !name) return

    const previousId = editingGroup?.id
    const create = typeof previousId !== 'string'
    const id = create ? newGroupId : previousId
    const description = groupForm.description.trim()
    const memberIds = groupForm.memberIds
    const selfId = initialFriends[0].id
    const friendIds = memberIds.filter(memberId => typeof memberId === 'string')
    const includeSelf = memberIds.includes(selfId)

    setGroupError('')
    setFriendBusy(true)
    try {
      const { error } = await supabase.rpc('save_owned_group', {
        p_group_id: id,
        p_create: create,
        p_name: name,
        p_description: description,
        p_friend_ids: friendIds,
        p_include_self: includeSelf,
      })
      if (error) throw error

      const saved = { id, legacyId: create ? null : editingGroup.legacyId, name, description, memberIds }
      applyGroupChange(previousId, saved, {
        ...saved,
        memberIds: includeSelf ? [...friendIds, selfId] : friendIds,
      })
      setSharingVersion(v => v + 1)
      closeGroupModal()
    } catch {
      setGroupError('Could not confirm the group save. Your changes are still here.')
    } finally {
      setFriendBusy(false)
    }
  }

  function openDeleteGroupDialog() {
    if (friendBusy) return
    setDeleteGroupError('')
    deleteGroupDialog.current.showModal()
  }

  async function deleteGroup(group) {
    if (friendBusy) return
    setDeleteGroupError('')
    setFriendBusy(true)
    try {
      if (typeof group.id === 'string') {
        const { error } = await supabase.from('groups').delete()
          .eq('owner_id', userId).eq('id', group.id).select('id').single()
        if (error) throw error
      }
      deleteGroupDialog.current.close()
      setSharedGroups(current => current.filter(item => item.id !== group.id))
      applyGroupChange(group.id, null)
    } catch {
      setDeleteGroupError('Could not confirm group removal. Refresh to check before retrying.')
    } finally {
      setFriendBusy(false)
    }
  }

  function openHome() {
    setActivePage('home')
    setSelectedFriendId(null)
    setSelectedGroupId(null)
  }
  function openFriends() {
  setActivePage('friends')
  setSelectedFriendId(null)
  setSelectedGroupId(null)
}
  function openGroups() {
    setActivePage('groups')
    setSelectedFriendId(null)
    setSelectedGroupId(null)
  }
  function openDates() {
  setActivePage('dates')
  setSelectedFriendId(null)
  setSelectedGroupId(null)
}
  function openSettings() {
    setActivePage('settings')
    setSelectedFriendId(null)
    setSelectedGroupId(null)
  }
  function openFriendProfile(friendId) {
    setSelectedFriendId(friendId)
  }

  useEffect(() => {
    if (!selectedGroup || typeof selectedGroupId !== 'string') return
    let active = true
    async function refresh() {
      const { data, error } = await supabase.rpc('owned_group_friend_status', { p_group_id: selectedGroupId })
      if (!active) return
      setGroupStatusError(error ? 'Could not load invitation statuses. Try returning to this group.' : '')
      if (!error) setGroupFriendStatuses(current => ({ ...current, [selectedGroupId]: Object.fromEntries((data || []).map(row => [row.friend_row_id, row.status])) }))
    }
    refresh()
    window.addEventListener('focus', refresh)
    const timer = window.setInterval(refresh, 30000)
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [selectedGroupId, selectedGroup, sharingVersion])

  const groupMembers = selectedGroup
    ? friends.filter(friend =>
        selectedGroup.memberIds.includes(friend.id) && groupFriendStatuses[selectedGroup.id]?.[friend.id] !== 'declined'
      )
    : []
  const upcomingDates = getUpcomingDates()

const displayedFriends = friends
  .filter(friend => {
    const query = searchQuery.toLowerCase().trim()

    return (
      friend.name.toLowerCase().includes(query) ||
      friend.city.toLowerCase().includes(query) ||
      friend.country.toLowerCase().includes(query)
    )
  })
  .sort((a, b) => {
    if (a.isYou) return -1
    if (b.isYou) return 1

    if (Boolean(a.isFavorite) !== Boolean(b.isFavorite)) {
      return Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))
    }

    if (sortOrder === 'alphabetical') {
      return a.name.localeCompare(b.name)
    }

    if (sortOrder === 'recent') {
      return friends.indexOf(b) - friends.indexOf(a)
    }

    return 0
  })
  if (dataLoading) {
    return <div className="auth-page">Loading farlings...</div>
  }

  const accountName = userProfile?.display_name?.trim()
    || user.user_metadata?.display_name?.trim()
    || user.user_metadata?.full_name?.trim()
    || user.user_metadata?.name?.trim()
    || ''
  const accountInitial = accountName
    ? Array.from(accountName)[0].toLocaleUpperCase()
    : '?'

  const signOutControls = (
    <>
      <button type="button" onClick={handleSignOut} disabled={signingOut || profileSaving || friendBusy}>
        {signingOut ? 'Signing out…' : 'Sign out'}
      </button>
      {signOutError && <p className="profile-error" role="alert">{signOutError}</p>}
    </>
  )

  if (dataError) {
    return (
      <div className="auth-page">
        <div>
          <p>{dataError}</p>
          <div className="profile-save">{signOutControls}</div>
        </div>
      </div>
    )
  }

  const dashboardHome = activePage === 'home' && !selectedFriend
  const navigate = { home: openHome, friends: openFriends, dates: openDates, groups: openGroups, settings: openSettings }
  const plannerFriends = dashboardHome ? friends.filter(friend => !friend.isYou).map(friend => ({
    id: friend.id,
    name: friend.name,
    color: friend.color,
    dark: darkMode ? displayFriendColor(friend.color) : friend.color,
    timezone: meetingFriendTimezone(friend, linkedFriendIds, sharedFriendDetails),
  })) : []
  const headerDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(currentTime)

  return (
    <div className={`app dashboard-shell ${sidebarCollapsed ? 'dashboard-rail' : ''}`}>
      <dialog ref={unsavedDialog} className="friend-modal remove-friend-dialog" aria-labelledby="unsaved-heading"
        onClose={() => { pendingAction.current = null }}>
        <h2 id="unsaved-heading">You have unsaved changes</h2>
        <p>Keep editing to save your changes, or discard them to continue.</p>
        <div className="modal-actions">
          <button className="save-button" onClick={keepEditing}>Keep editing</button>
          <button className="cancel-button" onClick={discardChanges}>Discard changes</button>
        </div>
      </dialog>
      <DashboardNavigation userId={userId} onFriendInvites={() => checkChanges(() => { openAddModal(); setShowFriendRequests(true) })} page={activePage} onNavigate={page => checkChanges(navigate[page])}
        collapsed={sidebarCollapsed} onToggleSidebar={() => setSidebarCollapsed(current => !current)}
        name={accountName} username={userProfile?.username} initial={accountInitial} dateLabel={headerDate}
        darkMode={darkMode} onToggleDarkMode={toggleDarkMode} onSignOut={() => checkChanges(handleSignOut)}
        signingOut={signingOut} signOutDisabled={signingOut || profileSaving || friendBusy} />

      <main className={`main-content dashboard-content ${dashboardHome ? 'dashboard-home-main' : ''}`}>
        <div className={dashboardHome ? 'dashboard-home' : 'dashboard-page'}>
        {signOutError && <p className="profile-error" role="alert">{signOutError}</p>}

        {activePage === 'settings' && !selectedFriend ? (
  <section className="settings-page">
    <div className="settings-page-heading">
      <div>
        <p className="welcome-note">MAKE IT YOURS</p>
        <h1>Settings.</h1>
        <p className="welcome-description">
          A few little things to make farlings feel like yours.
        </p>
      </div>
    </div>

    <div className="settings-section">
      <div className="settings-section-heading">
        <h2>Your profile</h2>
        <p>Manage how you appear to your friends on farlings.</p>
      </div>

      <div className="setting-item">
        <div>
          <h3>Display name</h3>
          <p>Your name as it appears in the app.</p>
        </div>
        <input
          type="text"
          value={profileName}
          onChange={event => setProfileName(event.target.value)}
          placeholder="Your name"
        />
      </div>

      <div className="setting-item">
        <div>
          <h3>Username</h3>
          <p>Your unique farlings username.</p>
        </div>
        <input
          type="text"
          value={profileUsername}
          onChange={event => setProfileUsername(event.target.value.toLowerCase())}
          placeholder="Your username"
        />
      </div>
      <div className="profile-save">
        {profileDirty && <span className="save-reminder" role="status">Unsaved changes</span>}
        <button onClick={handleProfileSave} disabled={profileSaving || signingOut}>
          {profileSaving ? 'Saving...' : 'Save changes'}
        </button>
        {profileError && <p className="profile-error">{profileError}</p>}
        {!profileDirty && profileMessage && <p className="profile-message">{profileMessage}</p>}
      </div>
    </div>

    <div className="settings-section">
      <div className="settings-section-heading">
        <h2>Time & display</h2>
        <p>Choose how times and dates appear throughout your world.</p>
      </div>

      <div className="setting-item">
        <div>
          <h3>City</h3>
          <p>{[user.user_metadata?.account_city, user.user_metadata?.account_country].filter(Boolean).join(', ') || 'No city set'}</p>
        </div>
        <div className="settings-controls">
          <button type="button" className="profile-edit-button" disabled={signingOut || friendBusy || profileSaving}
            onClick={() => checkChanges(onEditLocation)}>
            {user.user_metadata?.account_city ? 'Change city' : 'Set city'}
          </button>
        </div>
      </div>

      <TimezoneSharing userId={userId} busy={signingOut} />
      <GroupProfileSharing key={userId} userId={userId} timezone={accountMapTimezone} country={accountMapCountry} city={accountMapCity} busy={signingOut} />
      <CountrySharing userId={userId} country={user.user_metadata?.account_country} busy={signingOut} />

      <div className="setting-item">
        <div>
          <h3>Clock format</h3>
          <p>Choose between 12-hour and 24-hour time.</p>
        </div>
        <div className="settings-controls">
          <select aria-label="Clock format"
            value={timeFormat}
            onChange={event => setTimeFormat(event.target.value)}
          >
            <option value="12">12-hour (3:45 PM)</option>
            <option value="24">24-hour (15:45)</option>
          </select>
        </div>
      </div>

      <div className="setting-item">
        <div>
          <h3>Date format</h3>
          <p>Choose how dates appear throughout your world.</p>
        </div>
        <div className="settings-controls">
          <select aria-label="Date format"
            value={dateFormat}
            onChange={event => setDateFormat(event.target.value)}
          >
            <option value="day-first">Day first (22 Dec)</option>
            <option value="month-first">Month first (Dec 22)</option>
          </select>
        </div>
      </div>
    </div>

    <LegalLinks />
  </section>
) : activePage === 'map' && !selectedFriend ? (
  <FriendsMap markers={mapMarkers} onHome={openHome} onFriends={openFriends} />
) : activePage === 'friends' && !selectedFriend ? (

  <section className="friends-page">
    <div className="friends-page-heading">
      <div>
        <p className="welcome-note">YOUR CIRCLE</p>
        <h1>Your friends.</h1>
        <p className="welcome-description">
          Everyone you want to keep a little closer.
        </p>
      </div>

      <div className="friend-request-actions">
        <button type="button" className="cancel-button" disabled={friendBusy} onClick={() => {
          openAddModal()
          setShowFriendRequests(true)
        }}>
          Friend requests
        </button>
        <button type="button" className="add-button" disabled={friendBusy} onClick={openAddModal}>
          + Add a friend
        </button>
      </div>
    </div>

    <div className="friend-controls">
      <label className="friends-filter">
        <span>Search friends</span>
        <input
          type="search"
          placeholder="Name or place"
          value={searchQuery}
          onChange={event => setSearchQuery(event.target.value)}
        />
      </label>

      <label className="friends-filter">
        <span>Sort by</span>
        <select value={sortOrder} onChange={event => setSortOrder(event.target.value)}>
          <option value="default">Default order</option>
          <option value="alphabetical">Name (A–Z)</option>
          <option value="recent">Recently added</option>
        </select>
      </label>
    </div>

    <p className="section-subtitle">
      {displayedFriends.length} {displayedFriends.length === 1 ? 'person' : 'people'} in your circle.
    </p>

    {displayedFriends.length === 0 ? (
      <div className="empty-search">
        <h3>No people found</h3>
        <p>Try searching for a different name, city, or country.</p>
      </div>
    ) : (
      <div className="friend-grid">
        {displayedFriends.map(friend => (
          <article
            className="friend-card"
            key={friend.id}
            style={{ '--friend-color': displayFriendColor(friend.color) }}
            onClick={() => openFriendProfile(friend.id)}
            role="button"
            tabIndex={0}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                openFriendProfile(friend.id)
              }
            }}
          >
            <div className="friend-card-top">
              <div>
                <h3>{friend.name} {linkedFriendIds.has(friend.id) && <ConnectionIndicator />}</h3>
                <p>{[friend.city, friend.country].filter(Boolean).join(', ')}</p>
              </div>
              <div className="friend-card-actions">
                  {!friend.isYou && (
                    <button
                      disabled={friendBusy}
                      className={`favorite-button ${friend.isFavorite ? 'is-favorite' : ''}`}
                      onClick={event => {
                        event.stopPropagation()
                        toggleFavorite(friend)
                      }}
                      aria-label={friend.isFavorite ? 'Remove favorite' : 'Add favorite'}
                      aria-pressed={!!friend.isFavorite}
                    >
                      {friend.isFavorite ? '♥' : '♡'}
                    </button>
                  )}
                </div>
            </div>

            <div className="friend-card-clock">
              {renderCardTime(friend.timezone)}
            </div>

            <div className="friend-card-bottom">
              <span>{getTimeDifference(friend.timezone)}</span>
              <span>{getLocalDate(friend.timezone)}</span>
            </div>
          </article>
        ))}
      </div>
    )}
  </section>
) : activePage === 'dates' && !selectedFriend ? (

<section className="dates-page">
    <div className="dates-page-heading">
      <div>
        <p className="welcome-note">THE MOMENTS THAT MATTER</p>
        <h1>Dates & Countdowns.</h1>
        <p className="welcome-description">
          Birthdays, milestones, and little moments worth remembering.
        </p>
      </div>
    </div>

    <div className="dates-overview">
      <h2>Coming up</h2>
      <p className="section-subtitle">
        {upcomingDates.length === 0
          ? 'Your calendar is quiet for now.'
          : `${upcomingDates.length} upcoming ${upcomingDates.length === 1 ? 'date' : 'dates'} to look forward to.`}
      </p>
    </div>

    <UpcomingDateList dates={upcomingDates} onSelect={setSelectedDate} displayColor={displayFriendColor} showEmptyHint />
  </section>
) : activePage === 'groups' && !selectedFriend ? (
          sharedGroup ? (
            <SharedGroupPage friendByAccount={friendByAccount} onOpenFriend={openFriendProfile}
              key={sharedGroup.id} group={sharedGroup} userId={userId} timeFormat={timeFormat}
              onBack={() => setSelectedGroupId(null)}
              onLeave={() => {
                setSharedGroups(current => current.filter(item => item.id !== sharedGroup.id))
                setSelectedGroupId(null)
              }}>
              {selectedGroup && sharedGroup.is_owner && (
                <details className="group-tools">
                  <summary>Manage group</summary>
                  <div className="group-heading-actions">
                    <button className="profile-edit-button" onClick={() => openEditGroup(selectedGroup)}>Edit group</button>
                    <button className="profile-remove-button" onClick={openDeleteGroupDialog}>Delete group</button>
                  </div>
                  <GroupSharing groupId={selectedGroup.id} onChanged={() => setSharingVersion(v => v + 1)} />
                </details>
              )}
            </SharedGroupPage>
          ) : selectedGroup ? (
            <section className="groups-page">
              <button
                className="back-button"
                onClick={() => setSelectedGroupId(null)}
              >
                ← Back to groups
              </button>

              <div className="groups-page-heading">
                <div>
                  <p className="welcome-note">YOUR PEOPLE, TOGETHER</p>
                  <h1>{selectedGroup.name}</h1>
                  <p className="welcome-description">
                    {selectedGroup.description || 'Your little corner of the world.'}
                  </p>
                </div>

                <div className="group-heading-actions">
                  <button
                    className="profile-edit-button"
                    onClick={() => openEditGroup(selectedGroup)}
                  >
                    Edit group
                  </button>

                  <button
                    className="profile-remove-button"
                    disabled={friendBusy}
                    onClick={openDeleteGroupDialog}
                  >
                    Delete group
                  </button>
                </div>
              </div>

              {typeof selectedGroup.id === 'string' && (
                <details className="group-tools">
                  <summary>Share group &amp; manage invitations</summary>
                  <GroupSharing key={selectedGroup.id} groupId={selectedGroup.id} />
                </details>
              )}

              <div className="group-members-heading">
                <div>
                  <h2>Members</h2>
                  <p className="section-subtitle">
                    {groupMembers.length} {groupMembers.length === 1 ? 'person' : 'people'} · invitation status shown below.
                  </p>
                </div>

                <button
                  className="add-button"
                  onClick={() => openEditGroup(selectedGroup)}
                >
                  + Manage members
                </button>
              </div>

              {groupStatusError && <p className="profile-error" role="alert">{groupStatusError}</p>}
              {groupMembers.length === 0 ? (
                <div className="groups-empty">
                  <p>No members yet.</p>
                  <span>Add some friends to bring this group together.</span>
                </div>
              ) : (
                <div className="friend-grid">
                  {groupMembers.map(friend => (
                    <article
                      className="friend-card"
                      key={friend.id}
                      style={{ '--friend-color': displayFriendColor(friend.color) }}
                      onClick={() => {
                        openFriendProfile(friend.id)
                      }}
                      onKeyDown={event => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        openFriendProfile(friend.id)
                      }
                    }}
                      role="button"
                      tabIndex={0}
                    >
                      <div className="friend-card-top">
                        <div>
                          <h3>{friend.name} {linkedFriendIds.has(friend.id) && <ConnectionIndicator />}</h3>
                          {linkedFriendIds.has(friend.id) && <p className="group-invitation-status">{
                            ({ accepted: 'Joined', pending: 'Invitation pending', not_invited: 'Not invited yet' })[groupFriendStatuses[selectedGroup.id]?.[friend.id]] || 'Checking invitation…'
                          }</p>}
                          <p>{[friend.city, friend.country].filter(Boolean).join(', ')}</p>
                        </div>
                      <div className="friend-card-actions">
                        {!friend.isYou && (
                          <button
                            disabled={friendBusy}
                            className={`favorite-button ${friend.isFavorite ? 'is-favorite' : ''}`}
                            onClick={event => {
                              event.stopPropagation()
                              toggleFavorite(friend)
                            }}
                            aria-label={friend.isFavorite ? 'Remove favorite' : 'Add favorite'}
                            aria-pressed={!!friend.isFavorite}
                          >
                            {friend.isFavorite ? '♥' : '♡'}
                          </button>
                        )}
                      </div>                      
                      </div>

                      <div className="friend-card-clock">
                        {renderCardTime(friend.timezone)}
                      </div>

                      <div className="friend-card-bottom">
                        <span>{getTimeDifference(friend.timezone)}</span>
                        <span>{getLocalDate(friend.timezone)}</span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section className="groups-page">
              <div className="groups-page-heading">
                <div>
                  <p className="welcome-note">YOUR PEOPLE, TOGETHER</p>
                  <h1>Your groups.</h1>
                  <p className="welcome-description">
                    Keep different circles of your life in one place.
                  </p>
                </div>

                <button
                  className="add-button"
                  onClick={openCreateGroup}
                >
                  + Create a group
                </button>
              </div>

              <GroupSharing inviteToken={groupInviteToken} onDismissInvite={clearGroupInvite}
                onJoined={invite => {
                  joinedInvite.current = invite
                  setGroupFilter('All')
                  setSharingVersion(v => v + 1)
                }} />
              {sharingError && <p role="alert">Couldn’t load shared groups. Refresh to try again.</p>}
              <div className="group-filters" role="group" aria-label="Filter groups">
                {['All', 'Shared', 'Manual'].map(filter => (
                  <button key={filter} aria-pressed={groupFilter === filter} onClick={() => setGroupFilter(filter)}>{filter}</button>
                ))}
              </div>

              {visibleGroups.length === 0 && groupFilter !== 'All' ? (
                <p className="section-subtitle">No {groupFilter.toLowerCase()} groups yet.</p>
              ) : visibleGroups.length === 0 ? (
                <div className="groups-empty">
                  <h2>No groups yet.</h2>
                  <p>
                    Create your first group to bring your favourite people together.
                  </p>
                  <button
                    className="add-button"
                    onClick={openCreateGroup}
                  >
                    + Create your first group
                  </button>
                </div>
              ) : (
                <div className="groups-list">
                  {visibleGroups.map(group => {
                    const shared = sharedById.get(group.id)
                    const memberCount = shared ? shared.members.length + 1 : friends.filter(friend =>
                      group.memberIds.includes(friend.id)
                    ).length

                    return (
                      <div
                        className="group-list-item"
                        key={group.id}
                        onClick={() => setSelectedGroupId(group.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={event => {
                          if (event.key === 'Enter') {
                            setSelectedGroupId(group.id)
                          }
                        }}
                      >
                        <div className="group-list-main">
                          <h2>{group.name} {shared && <ConnectionIndicator label="Shared group" />}</h2>
                          <p>
                            {group.description || 'A group of your favourite people.'}
                          </p>
                        </div>

                        <span className="group-member-count">
                          {memberCount} {memberCount === 1 ? 'member' : 'members'}
                        </span>

                        <span className="group-arrow">→</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )
        ) : selectedFriend ? (
          <section className="friend-profile">
            <button
              className="back-button"
              onClick={() => checkChanges(() => setSelectedFriendId(null))}
            >
              ← Back to {activePage === 'groups' ? 'group' : 'your people'}
            </button>

            <div
              className="profile-heading"
              style={{ '--friend-color': displayFriendColor(selectedFriend.color) }}
            >
              <div className="profile-identity">
                <span className="profile-location">
                  {[selectedFriend.city, selectedFriend.country].filter(Boolean).join(', ')}
                </span>

                <h1>{selectedFriend.name} {linkedFriendIds.has(selectedFriend.id) && <ConnectionIndicator />}</h1>

               <p>
                {getTimezoneAbbr(selectedFriend.timezone)}
              </p>
              </div>

              <div className="profile-clock">
                {getLocalTime(selectedFriend.timezone)}
              </div>

              <div className="profile-time-info">
                <span>{getTimeDifference(selectedFriend.timezone)}</span>
                <span>{getLocalDate(selectedFriend.timezone)}</span>
              </div>
            </div>

            <div className="profile-actions">
              <button
                className="profile-edit-button"
                disabled={friendBusy}
                onClick={() => checkChanges(() => openEditModal(selectedFriend))}
              >
                Edit details
              </button>

              {!selectedFriend.isYou && (
                <button
                  className="profile-remove-button"
                  disabled={friendBusy}
                  onClick={() => checkChanges(() => openRemoveFriendDialog(selectedFriend))}
                >
                  Remove friend
                </button>
              )}
            </div>

            <div className="profile-content">
              <section className="profile-section">
                <h2>Private notes</h2>
                <p>Little things you want to remember about them.</p>

                <textarea
                  className="private-notes"
                  value={selectedFriend.notes || ''}
                  onChange={event =>
                    updateFriend(selectedFriend.id, {
                      notes: event.target.value,
                    })
                  }
                  placeholder="Write something you want to remember..."
                />
                {noteDirty && <p className="save-reminder" role="status">Unsaved note</p>}
                {typeof selectedFriend.id === 'string' && (
                  <button
                    type="button"
                    className="profile-edit-button"
                    disabled={friendBusy || !noteDirty}
                    onClick={() => savePrivateNote(selectedFriend)}
                  >
                    Save note
                  </button>
                )}
              </section>

              <section className="profile-section profile-dates">
                <h2>Important dates</h2>
                <p>Birthdays, milestones, and little moments to remember.</p>

                <form
                  className="date-form"
                  onSubmit={event => {
                    event.preventDefault()
                    addFriendDate(selectedFriend.id)
                  }}
                >
                  <input
                    type="text"
                    placeholder="e.g. Birthday"
                    aria-label="Event title"
                    value={dateForm.title}
                    onChange={event =>
                      setDateForm({ ...dateForm, title: event.target.value })
                    }
                  />

                  <label className="important-date-field">
                    <input
                      type="date"
                      aria-label="Event date"
                      value={dateForm.date}
                      onChange={event =>
                        setDateForm({ ...dateForm, date: event.target.value })
                      }
                    />
                    {!dateForm.date && <span aria-hidden="true">Choose a date</span>}
                  </label>
                  <input
                    type="time"
                    aria-label="Event time"
                    value={dateForm.time}
                    onChange={event =>
                      setDateForm({ ...dateForm, time: event.target.value })
                    }
                  />

                  <label className="recurring-option">
                    <input
                      type="checkbox"
                      checked={dateForm.recurring}
                      onChange={event =>
                        setDateForm({
                          ...dateForm,
                          recurring: event.target.checked,
                        })
                      }
                    />
                    Repeats every year
                  </label>
              <label className="recurring-option">
              <input
                type="checkbox"
                checked={dateForm.isBirthday}
                onChange={event =>
                  setDateForm({
                    ...dateForm,
                    isBirthday: event.target.checked,
                  })
                }
              />
              Is this a birthday?
            </label>

                  {dateDirty && <p className="save-reminder" role="status">Unsaved date</p>}
                  <button type="submit" className="save-button" disabled={friendBusy}>
                    {dateDirty ? 'Save date' : '+ Add date'}
                  </button>
                </form>

                <div className="friend-dates-list">
                  {(selectedFriend.dates || []).length === 0 ? (
                    <p className="empty-dates">
                      No important dates added yet.
                    </p>
                  ) : (
                    selectedFriend.dates.map(date => (
                      <div className="friend-date-item" key={date.id}>
                        <div>
                          <strong>{date.title}</strong>
                          <p>
                            {new Date(`${date.date}T12:00:00`).toLocaleDateString(
                              'en-US',
                              { day: 'numeric', month: 'long', year: 'numeric' }
                            )}
                            {date.recurring && ' · Every year'}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={friendBusy}
                          onClick={() =>
                            removeFriendDate(selectedFriend.id, date.id)
                          }
                          aria-label={`Remove ${date.title}`}
                        >
                          ×
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </section>
        ) : (
          <>
            <section className="welcome">
              <div>
                <p className="welcome-note">YOUR WORLD, AT A GLANCE</p>
                <h1>Hey, {userProfile?.display_name || 'there'}.</h1>
                <p className="welcome-description">
                  Here's where everyone is right now.
                </p>
              </div>
            </section>

            <section className="people-section">
  <div className="section-heading">
    <div>
      <h2>Your people</h2>
      <p className="section-subtitle">
        A little glimpse of everyone's world.
      </p>
    </div>

    <button
      className="cancel-button"
      onClick={openFriends}
    >
      View all friends →
    </button>
  </div>

  {friends.length === 0 ? (
    <div className="empty-search">
      <h3>Your circle is empty.</h3>
      <p>Add someone to see their local time here.</p>
      <button className="add-button" onClick={openAddModal}>
        + Add a friend
      </button>
    </div>
  ) : (
    <div className="friend-grid">
  {[...friends]
  .sort((a, b) => {
    if (a.isYou) return -1
    if (b.isYou) return 1

    return Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))
  })
  .slice(0, 3)
  .map(friend => (
        <article
          className="friend-card"
          key={friend.id}
          style={{ '--friend-color': displayFriendColor(friend.color) }}
          onClick={() => openFriendProfile(friend.id)}
          role="button"
          tabIndex={0}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              openFriendProfile(friend.id)
            }
          }}
        >
          <div className="friend-card-top">
            <div>
              <h3>{friend.name} {linkedFriendIds.has(friend.id) && <ConnectionIndicator />}</h3>
              <p>{[friend.city, friend.country].filter(Boolean).join(', ')}</p>
            </div>

            <div className="friend-card-actions">
              {!friend.isYou && (
                <button
                  disabled={friendBusy}
                  className={`favorite-button ${friend.isFavorite ? 'is-favorite' : ''}`}
                  onClick={event => {
                    event.stopPropagation()
                    toggleFavorite(friend)
                  }}
                  onKeyDown={event => event.stopPropagation()}
                  aria-label={friend.isFavorite ? 'Remove favorite' : 'Add favorite'}
                  aria-pressed={!!friend.isFavorite}
                >
                  {friend.isFavorite ? '♥' : '♡'}
                </button>
              )}
            </div>
          </div>

          <div className="friend-card-clock">
            {renderCardTime(friend.timezone)}
          </div>

          <div className="friend-card-bottom">
            <span>{getTimeDifference(friend.timezone)}</span>
            <span>{getLocalDate(friend.timezone)}</span>
          </div>
        </article>
      ))}
    </div>
  )}
</section>
            <MeetingPlanner friends={plannerFriends} groups={groups} ownTimezone={ownTimezone}
              timeFormat={timeFormat} currentTime={currentTime} onAddFriend={openAddModal} onViewMap={() => setActivePage('map')} />
            <section className="upcoming-section">
              <div className="section-heading">
                <div>
                  <h2>Coming up</h2>
                  <p className="section-subtitle">
                    Little moments worth remembering.
                  </p>
                </div>
                <button type="button" className="cancel-button" onClick={openDates}>
                  See all dates →
                </button>
              </div>

              <UpcomingDateList dates={upcomingDates} onSelect={setSelectedDate} displayColor={displayFriendColor} />
            </section>
          </>
        )}
        </div>
      </main>
    {/* COUNTDOWN MODAL */}

{selectedDate && (
  <div
    className="modal-backdrop"
    onMouseDown={event => {
      if (event.target === event.currentTarget) {
        setSelectedDate(null)
      }
    }}
  >
    <div className="friend-modal" role="dialog" aria-modal="true" aria-labelledby="countdown-title">
      <div className="modal-heading">
        <div>
          <p className="welcome-note">COUNTING DOWN TO</p>
          <h2 id="countdown-title">{selectedDate.title}</h2>
          <p>
          For {selectedDate.friendName}
          {selectedDate.timezone && (
            <> · Their local time ({friends.find(
              friend => friend.id === selectedDate.friendId
            )?.city})</>
          )}
        </p>
        </div>

        <button
          className="modal-close"
          onClick={() => setSelectedDate(null)}
          aria-label="Close"
        >
          ×
        </button>
      </div>

      <div className="countdown-display">
  {(() => {
    const countdown = getCountdownParts(selectedDate.nextDate)

    return (
      <>
        <div className="countdown-units">
          {[
            { value: countdown.days, label: 'DAYS' },
            { value: countdown.hours, label: 'HOURS' },
            { value: countdown.minutes, label: 'MINUTES' },
            { value: countdown.seconds, label: 'SECONDS' },
          ].map(unit => (
            <div className="countdown-unit" key={unit.label}>
              <strong>
                {String(unit.value).padStart(2, '0')}
              </strong>
              <span>{unit.label}</span>
            </div>
          ))}
        </div>

        <p>
        {selectedDate.nextDate.toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })}
        {selectedDate.isBirthday && (
          <> · Turning {selectedDate.turningAge}!</>
        )}
      </p>
      </>
    )
  })()}
</div>
    </div>
  </div>
)}
      {selectedGroup && (
              <dialog
                ref={deleteGroupDialog}
                className="friend-modal remove-friend-dialog"
                aria-labelledby="delete-group-title"
                aria-describedby="delete-group-description"
                onCancel={event => {
                  if (friendBusy) event.preventDefault()
                }}
              >
                <div className="modal-heading">
                  <div>
                    <h2 id="delete-group-title">Delete {selectedGroup.name}?</h2>
                    <p id="delete-group-description">
                      This permanently deletes the group for everyone. Invitations and invite links will stop working.
                      Your friends will stay on your Friends list.
                    </p>
                  </div>
                </div>
                {deleteGroupError && <p className="profile-error" role="alert">{deleteGroupError}</p>}
                <div className="modal-actions">
                  <button type="button" className="cancel-button" disabled={friendBusy}
                    onClick={() => deleteGroupDialog.current.close()}>
                    Keep group
                  </button>
                  <button type="button" className="save-button remove-friend-confirm" disabled={friendBusy}
                    onClick={() => deleteGroup(selectedGroup)}>
                    {friendBusy ? 'Deleting…' : 'Delete group'}
                  </button>
                </div>
              </dialog>

      )}
      <dialog
        ref={removeFriendDialog}
        className="friend-modal remove-friend-dialog"
        aria-labelledby="remove-friend-title"
        aria-describedby="remove-friend-description"
        onCancel={event => {
          if (friendBusy) event.preventDefault()
        }}
      >
        <div className="modal-heading">
          <div>
            <h2 id="remove-friend-title">Remove {friendToRemove?.name}?</h2>
            <p id="remove-friend-description">
              This permanently deletes your notes and dates for this friend and removes them from your groups.
            </p>
          </div>
        </div>
        {removeFriendError && <p className="profile-error" role="alert">{removeFriendError}</p>}
        <div className="modal-actions">
          <button
            ref={keepFriendButton}
            type="button"
            className="cancel-button"
            aria-disabled={friendBusy}
            onClick={() => {
              if (!friendBusy) removeFriendDialog.current.close()
            }}
          >
            Keep friend
          </button>
          <button type="button" className="save-button remove-friend-confirm" disabled={friendBusy}
            onClick={confirmRemoveFriend}>
            {friendBusy ? 'Removing…' : 'Remove friend'}
          </button>
        </div>
      </dialog>

      {/* FRIEND MODAL */}

      {isModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={event => {
            if (!friendBusy && event.target === event.currentTarget) checkChanges(closeModal)
          }}
        >
          <div className="friend-modal" inert={friendBusy}>
            <div className="modal-heading">
              <div>
                <h2>
                  {editingFriend ? 'Edit friend' : showFriendRequests ? 'Friend requests' : 'Add someone new'}
                </h2>
                <p>
                  {editingFriend
                    ? 'Update their details.'
                    : showFriendRequests ? 'Connect with someone on farlings.' : 'A little closer, no matter the distance.'}
                </p>
              </div>

              <button
                className="modal-close"
                onClick={() => checkChanges(closeModal)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            {!editingFriend && (
              <div className="friend-dialog-switch" aria-label="Add friend options" role="group">
                <button type="button" aria-pressed={!showFriendRequests} onClick={() => setShowFriendRequests(false)}>
                  Add manually
                </button>
                <button type="button" aria-pressed={showFriendRequests} onClick={() => checkChanges(() => setShowFriendRequests(true))}>
                  Friend requests
                </button>
              </div>
            )}
            {showFriendRequests ? (
              <FriendRequests
                userId={userId}
                ownUsername={userProfile?.username}
                friendInvite={friendInvite}
                onInviteHandled={clearFriendInvite}
                busy={friendBusy}
                setBusy={setFriendBusy}
                onAccept={row => {
                  if (row.friend_id) setFriendByAccount(current => ({ ...current, [row.friend_id]: row.id }))
                  setLinkedFriendIds(current => new Set(current).add(row.id))
                  if (!friends.some(friend => friend.id === row.id)) {
                    applyFriendChange(null, mapFriend(row))
                  }
                  setFriendDetailsVersion(current => current + 1)
                }}
              />
            ) : (
            <form onSubmit={handleSubmit}>
              <label>
                Name
                <input
                  value={form.name}
                  onChange={event =>
                    setForm({ ...form, name: event.target.value })
                  }
                  placeholder="Their name"
                  autoFocus
                />
              </label>

            <div className="form-row">
            <div className="friend-location-field">
              <label>
                City / State
                <input
                  value={form.city}
                  onChange={event => {
                    setForm({ ...form, city: event.target.value, country: '', timezone: '' })
                    setFormError('')
                  }}
                  onBlur={() => {
                    if (locationChoices.length === 1) selectFriendLocation(locationChoices[0])
                  }}
                  placeholder="e.g. Chicago, IL"
                />
              </label>
              {locationChoices.length > 1 && (
                <ul className="auth-city-results friend-location-results" aria-label="Matching cities and states">
                  {locationChoices.map(choice => (
                    <li key={choice.key}>
                      <button type="button" onClick={() => selectFriendLocation(choice)}>{choice.label}</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <label>
              Country
              <input
                value={form.country}
                readOnly
                placeholder="Filled automatically"
              />
            </label>
          </div>

          <label>
            Timezone
            <input
              value={getTimezoneAbbr(form.timezone)}
              readOnly
              placeholder="Filled automatically"
            />
          </label>

            
              <div className="color-field">
                <span>Choose their color</span>
                <div className="color-options">
                  {friendColors.map(color => (
                    <button
                      type="button"
                      key={color}
                      className={`color-option ${
                        form.color === color ? 'selected' : ''
                      }`}
                      style={{ '--swatch-color': displayFriendColor(color) }}
                      onClick={() => setForm({ ...form, color })}
                      aria-label={`Choose color ${color}`}
                      aria-pressed={form.color === color}
                    />
                  ))}
                </div>
              </div>

              {formError && (
                <p className="form-error">{formError}</p>
              )}

              <div className="modal-save-area">
                {friendDirty && <span className="save-reminder" role="status">Unsaved changes</span>}
                <div className="modal-actions">
                <button
                  type="button"
                  className="cancel-button"
                  onClick={() => checkChanges(closeModal)}
                >
                  Cancel
                </button>

                <button type="submit" className="save-button">
                  {friendBusy ? 'Saving…' : editingFriend ? 'Save changes' : 'Add friend'}
                </button>
                </div>
              </div>
            </form>
            )}
          </div>
        </div>
      )}

      {/* GROUP MODAL */}

      {isGroupModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={event => {
            if (!friendBusy && event.target === event.currentTarget) {
              checkChanges(closeGroupModal)
            }
          }}
        >
          <div className="friend-modal group-modal" inert={friendBusy}>
            <div className="modal-heading">
              <div>
                <h2>
                  {editingGroup ? 'Edit group' : 'Create a group'}
                </h2>
                <p>
                  Bring your favourite people together.
                </p>
              </div>

              <button
                className="modal-close"
                onClick={() => checkChanges(closeGroupModal)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form onSubmit={saveGroup}>
              <label>
                Group name
                <input
                  value={groupForm.name}
                  onChange={event =>
                    setGroupForm({
                      ...groupForm,
                      name: event.target.value,
                    })
                  }
                  placeholder="e.g. University friends"
                  autoFocus
                />
              </label>

              <label>
                Description
                <input
                  value={groupForm.description}
                  onChange={event =>
                    setGroupForm({
                      ...groupForm,
                      description: event.target.value,
                    })
                  }
                  placeholder="A little description (optional)"
                />
              </label>

              <div className="group-member-picker">
                <h3>Add people</h3>
                <p>Select everyone who belongs in this group.</p>

                {friends.length === 0 ? (
                  <p>No friends available yet.</p>
                ) : (
                  <div className="group-member-options">
                    {friends.map(friend => (
                      <label
                        className="group-member-option"
                        key={friend.id}
                      >
                        <input
                          type="checkbox"
                          checked={groupForm.memberIds.includes(friend.id)}
                          onChange={() => toggleGroupMember(friend.id)}
                        />

                        <span
                          className="group-member-dot"
                          style={{ backgroundColor: displayFriendColor(friend.color) }}
                        />

                        <span>{friend.name} {linkedFriendIds.has(friend.id) && <ConnectionIndicator />}</span>
                        <small>{friend.city}</small>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <p className="section-subtitle">Connected friends you add will receive a group invitation. They can choose whether to join.</p>
              {groupError && <p className="form-error" role="alert">{groupError}</p>}
              <div className="modal-save-area">
                {groupDirty && <span className="save-reminder" role="status">Unsaved changes</span>}
                <div className="modal-actions">
                <button
                  type="button"
                  className="cancel-button"
                  onClick={() => checkChanges(closeGroupModal)}
                >
                  Cancel
                </button>

                <button type="submit" className="save-button">
                  {friendBusy ? 'Saving…' : editingGroup ? 'Save changes' : 'Create group'}
                </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  
  )
}

export default App
