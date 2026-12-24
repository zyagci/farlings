import { supabase } from './supabaseClient'
import { useState, useEffect } from 'react'
import cityTimezones from 'city-timezones'
import moment from 'moment-timezone'
import './App.css'
import Auth from './Auth'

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

const friendColors = [
  '#D98560', // Terracotta
  '#B98568', // Clay
  '#82977C', // Sage
  '#7895B2', // Dusty blue
  '#A28AB5', // Lavender
  '#C78391', // Dusty rose
  '#78A99A', // Seafoam
  '#B49A67', // Mustard

  '#C49A7A', // Sand
  '#9B806B', // Mocha
  '#A3A875', // Olive
  '#6F8990', // Slate teal
  '#C28DAD', // Mauve
  '#D49B78', // Peach
  '#8E9DBB', // Periwinkle
  '#A68C78', // Taupe
]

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

function App() {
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
      .eq('id', session.user.id)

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
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [userProfile, setUserProfile] = useState(null)
  const [profileName, setProfileName] = useState('')
  const [profileUsername, setProfileUsername] = useState('')
  const [profileMessage, setProfileMessage] = useState('')
  const [profileError, setProfileError] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  
  async function migrateLocalData() {
  const savedFriends = JSON.parse(
    localStorage.getItem('clockthatgang-friends') || '[]'
  )

  const savedGroups = JSON.parse(
    localStorage.getItem('clockthatgang-groups') || '[]'
  )

  const oldFriends = savedFriends.filter(friend => !friend.isYou)
  const selfEntry = savedFriends.find(friend => friend.isYou)

  // Migrate friends
  const { data: existingFriends, error: friendsError } = await supabase
    .from('friends')
    .select('id, legacy_id')
    .eq('owner_id', session.user.id)

  if (friendsError) throw friendsError

  const migratedFriends = []

  for (const friend of oldFriends) {
    const oldId = friend.legacyId ?? friend.id

    const existing = existingFriends.find(
      item => item.legacy_id === String(oldId)
      )

    let newId = existing?.id

    if (!newId) {
      const { data, error } = await supabase
        .from('friends')
        .insert({
          owner_id: session.user.id,
          legacy_id: String(oldId),
          name: friend.name,
          city: friend.city,
          country: friend.country,
          timezone: friend.timezone,
          color: friend.color,
          is_favorite: !!friend.isFavorite,
        })
        .select('id')
        .single()

      if (error) throw error
      newId = data.id
    }

    migratedFriends.push({
      ...friend,
      id: newId,
      legacyId: String(oldId),
    })
  }

  // Migrate private notes and important dates
  for (const friend of migratedFriends) {
    if (friend.notes?.trim()) {
      const { error } = await supabase
        .from('friend_notes')
        .upsert(
          {
            owner_id: session.user.id,
            friend_id: friend.id,
            content: friend.notes,
          },
          { onConflict: 'owner_id,friend_id' }
        )

      if (error) throw error
    }

    const { data: existingDates, error: datesError } = await supabase
      .from('friend_dates')
      .select('legacy_id')
      .eq('owner_id', session.user.id)
      .eq('friend_id', friend.id)

    if (datesError) throw datesError

    for (const date of friend.dates || []) {
      if (
        existingDates.some(
          item => item.legacy_id === String(date.id)
        )
      ) continue

      const { error } = await supabase
        .from('friend_dates')
        .insert({
          owner_id: session.user.id,
          friend_id: friend.id,
          legacy_id: String(date.id),
          title: date.title,
          date: date.date,
          time: date.time || null,
          recurring: !!date.recurring,
          is_birthday: !!date.isBirthday,
        })

      if (error) throw error
    }
  }

  // Migrate groups
  const { data: existingGroups, error: groupsError } = await supabase
    .from('groups')
    .select('id, legacy_id')
    .eq('owner_id', session.user.id)

  if (groupsError) throw groupsError

  const migratedGroups = []

  for (const group of savedGroups) {
    const oldGroupId = group.legacyId ?? group.id
    const existing = existingGroups.find(
      item => item.legacy_id === String(oldGroupId)
    )

    let newId = existing?.id

    if (!newId) {
      const { data, error } = await supabase
        .from('groups')
        .insert({
          owner_id: session.user.id,
          legacy_id: String(oldGroupId),
          name: group.name,
          description: group.description || '',
        })
        .select('id')
        .single()

      if (error) throw error
      newId = data.id
    }

    migratedGroups.push({
      ...group,
      id: newId,
      legacy_id: String(oldGroupId),
    })
  }

  // Migrate group memberships
  for (let i = 0; i < savedGroups.length; i++) {
    const oldGroup = savedGroups[i]
    const newGroup = migratedGroups[i]

    for (const oldMemberId of oldGroup.memberIds || []) {
      if (
        selfEntry &&
        String(oldMemberId) === String(selfEntry.id)
      ) {
        const { error } = await supabase
          .from('group_members')
          .upsert(
            {
              group_id: newGroup.id,
              member_user_id: session.user.id,
            },
            { onConflict: 'group_id,member_user_id' }
          )

        if (error) throw error
        continue
      }

      const friend = migratedFriends.find(
        item => item.legacyId === String(oldMemberId)
      )

      if (!friend) continue

      const { error } = await supabase
        .from('group_members')
        .upsert(
          {
            group_id: newGroup.id,
            friend_id: friend.id,
          },
          { onConflict: 'group_id,friend_id' }
        )

      if (error) throw error
    }
  }

  return {
    friends: migratedFriends,
    groups: migratedGroups,
  }
}

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setAuthLoading(false)
    })
    
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      setAuthLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
  if (!session?.user) return

  async function loadProfile() {
    const { data, error } = await supabase
      .from('profiles')
      .select('username, display_name')
      .eq('id', session.user.id)
      .single()

    if (error) {
      console.error('Could not load profile:', error)
      return
    }

    setUserProfile(data)
    setProfileName(data.display_name)
    setProfileUsername(data.username)
  }

  loadProfile()
}, [session])

useEffect(() => {
  if (!session?.user) return

  async function loadUserData() {
    setDataLoading(true)
    setDataError('')

    try {
      const migratedData = await migrateLocalData()

      const { data: savedFriends, error: friendsError } = await supabase
        .from('friends')
        .select(`
          id,
          legacy_id,
          name,
          city,
          country,
          timezone,
          color,
          is_favorite,
          friend_notes(content),
          friend_dates(id, legacy_id, title, date, time, recurring, is_birthday)
        `)
        .eq('owner_id', session.user.id)

      if (friendsError) throw friendsError

      const loadedFriends = savedFriends.map(friend => ({
        id: friend.id,
        legacyId: friend.legacy_id,
        name: friend.name,
        city: friend.city,
        country: friend.country,
        timezone: friend.timezone,
        color: friend.color,
        isFavorite: friend.is_favorite,
        notes: friend.friend_notes?.[0]?.content || '',
        dates: (friend.friend_dates || []).map(date => ({
          id: date.id,
          legacyId: date.legacy_id,
          title: date.title,
          date: date.date,
          time: date.time,
          recurring: date.recurring,
          isBirthday: date.is_birthday,
        })),
      }))

      const { data: savedGroups, error: groupsError } = await supabase
        .from('groups')
        .select(`
          id,
          legacy_id,
          name,
          description,
          group_members(friend_id, member_user_id)
        `)
        .eq('owner_id', session.user.id)

      if (groupsError) throw groupsError

      const loadedGroups = savedGroups.map(group => ({
        id: group.id,
        legacyId: group.legacy_id,
        name: group.name,
        description: group.description,
        memberIds: (group.group_members || []).map(member =>
          member.member_user_id === session.user.id
            ? 'you'
            : member.friend_id
        ).filter(Boolean),
      }))

      setFriends([
        ...initialFriends,
        ...loadedFriends,
      ])
      setGroups(loadedGroups)
    } catch (error) {
      console.error('Could not load your data:', error)
      setDataError('We could not load your data. Please refresh and try again.')
    } finally {
      setDataLoading(false)
    }
  }

  loadUserData()
}, [session])

  const [currentTime, setCurrentTime] = useState(new Date())
  const [dataLoading, setDataLoading] = useState(false)
  const [dataError, setDataError] = useState('')

  const [friends, setFriends] = useState(() => {
  try {
    return JSON.parse(localStorage.getItem('clockthatgang-friends')) || initialFriends
  } catch {
    return initialFriends
  }
})

  const [selectedDate, setSelectedDate] = useState(null)

  const [groups, setGroups] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem('clockthatgang-groups')
      ) || []
    } catch {
      return []
    }
  })

  const [dateForm, setDateForm] = useState({
  title: '',
  date: '',
  time: '00:00',
  recurring: true,
  isBirthday: false,
})

  const [activePage, setActivePage] = useState(() => {
    return sessionStorage.getItem('farlings-active-page') || 'home'
})
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [selectedFriendId, setSelectedFriendId] = useState(() => {
  const saved = sessionStorage.getItem('farlings-selected-friend')
  return saved ? JSON.parse(saved) : null
})

const [selectedGroupId, setSelectedGroupId] = useState(() => {
  const saved = sessionStorage.getItem('farlings-selected-group')
  return saved ? JSON.parse(saved) : null
})

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingFriend, setEditingFriend] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')

  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false)
  const [editingGroup, setEditingGroup] = useState(null)
  const [groupForm, setGroupForm] = useState(emptyGroupForm)

  const [searchQuery, setSearchQuery] = useState('')
  const [sortOrder, setSortOrder] = useState('default')

  const [timeFormat, setTimeFormat] = useState(() => {
  return localStorage.getItem('clockthatgang-time-format') || '24'
})
  const [dateFormat, setDateFormat] = useState(() => {
  return localStorage.getItem('clockthatgang-date-format') || 'day-first'
})
  

  const selectedFriend = friends.find(
    friend => friend.id === selectedFriendId
  )

  const selectedGroup = groups.find(
    group => group.id === selectedGroupId
  )

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date())
    }, 1000)

    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
  sessionStorage.setItem('farlings-active-page', activePage)
}, [activePage])

  useEffect(() => {
    sessionStorage.setItem(
      'farlings-selected-friend',
      JSON.stringify(selectedFriendId)
    )
  }, [selectedFriendId])

  useEffect(() => {
    sessionStorage.setItem(
      'farlings-selected-group',
      JSON.stringify(selectedGroupId)
    )
  }, [selectedGroupId])

  useEffect(() => {
  if (dataLoading) return

  localStorage.setItem('clockthatgang-friends', JSON.stringify(friends))
}, [friends, dataLoading])

  useEffect(() => {
  if (dataLoading) return

  localStorage.setItem('clockthatgang-groups', JSON.stringify(groups))
}, [groups, dataLoading])

  useEffect(() => {
  localStorage.setItem('clockthatgang-time-format', timeFormat)
}, [timeFormat])

  useEffect(() => {
  localStorage.setItem('clockthatgang-date-format', dateFormat)
}, [dateFormat])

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
    const yourOffset = getOffsetMinutes('Europe/Istanbul', currentTime)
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
function handleCityLookup() {
  const cityName = form.city.trim()

  if (!cityName) return

  const matches = cityTimezones.lookupViaCity(cityName)

  if (matches.length === 0) {
    setForm(current => ({
      ...current,
      country: '',
      timezone: '',
    }))
    setFormError('City not found. Try another spelling.')
    return
  }

  const match = [...matches].sort(
    (a, b) => (b.pop || 0) - (a.pop || 0)
  )[0]

  setForm(current => ({
    ...current,
    city: match.city,
    country: match.country,
    timezone: match.timezone,
  }))

  setFormError('')
}
  function openAddModal() {
    setEditingFriend(null)
    setForm(emptyForm)
    setFormError('')
    setIsModalOpen(true)
  }

  function openEditModal(friend) {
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

  function closeModal() {
    setIsModalOpen(false)
    setEditingFriend(null)
    setForm(emptyForm)
    setFormError('')
  }

  function handleSubmit(event) {
    event.preventDefault()
    setFormError('')

    const cleanedForm = {
      name: form.name.trim(),
      city: form.city.trim(),
      country: form.country.trim(),
      timezone: form.timezone.trim(),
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

    if (editingFriend) {
      setFriends(current =>
        current.map(friend =>
          friend.id === editingFriend.id
            ? { ...friend, ...cleanedForm }
            : friend
        )
      )
    } else {
      setFriends(current => [
        ...current,
        {
          id: Date.now(),
          ...cleanedForm,
          notes: '',
        },
      ])
    }

    closeModal()
  }

  function removeFriend(friend) {
    const confirmed = window.confirm(
      `Are you sure you want to remove ${friend.name}?`
    )

    if (!confirmed) return

    setFriends(current =>
      current.filter(item => item.id !== friend.id)
    )

    setGroups(current =>
      current.map(group => ({
        ...group,
        memberIds: group.memberIds.filter(
          id => id !== friend.id
        ),
      }))
    )

    setSelectedFriendId(null)
  }
  function toggleFavorite(id) {
  setFriends(current =>
    current.map(friend =>
      friend.id === id
        ? { ...friend, isFavorite: !friend.isFavorite }
        : friend
    )
  )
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

  function addFriendDate(friendId) {
    if (!dateForm.title.trim() || !dateForm.date) return

    const newDate = {
      id: Date.now(),
      title: dateForm.title.trim(),
      date: dateForm.date,
      time: dateForm.time,
      recurring: dateForm.recurring,
      isBirthday: dateForm.isBirthday,

    }

    updateFriend(friendId, {
      dates: [...(selectedFriend.dates || []), newDate],
    })

    setDateForm({
      title: '',
      date: '',
      time: '00:00',
      recurring: true,
      isBirthday: false,
    })
  }

  function removeFriendDate(friendId, dateId) {
    updateFriend(friendId, {
      dates: (selectedFriend.dates || []).filter(
        date => date.id !== dateId
      ),
    })
  }

  // GROUP FUNCTIONS

  function openCreateGroup() {
    setEditingGroup(null)
    setGroupForm(emptyGroupForm)
    setIsGroupModalOpen(true)
  }

  function openEditGroup(group) {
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

  function saveGroup(event) {
    event.preventDefault()

    const name = groupForm.name.trim()

    if (!name) return

    if (editingGroup) {
      setGroups(current =>
        current.map(group =>
          group.id === editingGroup.id
            ? {
                ...group,
                name,
                description: groupForm.description.trim(),
                memberIds: groupForm.memberIds,
              }
            : group
        )
      )
    } else {
      const newGroup = {
        id: Date.now(),
        name,
        description: groupForm.description.trim(),
        memberIds: groupForm.memberIds,
      }

      setGroups(current => [...current, newGroup])
    }

    closeGroupModal()
  }

  function deleteGroup(group) {
    const confirmed = window.confirm(
      `Delete the group "${group.name}"?`
    )

    if (!confirmed) return

    setGroups(current =>
      current.filter(item => item.id !== group.id)
    )

    setSelectedGroupId(null)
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
    setActivePage('home')
    setSelectedGroupId(null)
    setSelectedFriendId(friendId)
  }

  const groupMembers = selectedGroup
    ? friends.filter(friend =>
        selectedGroup.memberIds.includes(friend.id)
      )
    : []
  const upcomingDates = getUpcomingDates()
  const timezoneStats = {
  zones: new Set(friends.map(friend => friend.timezone)).size,
  ahead: friends.filter(friend =>
    getOffsetMinutes(friend.timezone, currentTime) >
    getOffsetMinutes('Europe/Istanbul', currentTime)
  ).length,
  behind: friends.filter(friend =>
    getOffsetMinutes(friend.timezone, currentTime) <
    getOffsetMinutes('Europe/Istanbul', currentTime)
  ).length,
  same: friends.filter(friend =>
    getOffsetMinutes(friend.timezone, currentTime) ===
    getOffsetMinutes('Europe/Istanbul', currentTime)
  ).length,
}
  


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
      return b.id - a.id
    }

    return 0
  })
    if (authLoading) {
    return <div className="auth-page">Loading farlings...</div>
  }

  if (!session) {
    return <Auth />
  }
  

  if (dataError) {
    return <div className="auth-page">{dataError}</div>
  }

  return (
    <div className={`app ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <div
          className="logo"
          onClick={() => setSidebarCollapsed(prev => !prev)}
          role="button"
          tabIndex={0}
          aria-label="Toggle sidebar"
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              setSidebarCollapsed(prev => !prev)
            }
          }}
        >
          <h2>farlings</h2>
        </div>

        <nav className="navigation">
          <a
            href="#"
            className={`nav-item ${activePage === 'home' ? 'active' : ''}`}
            onClick={event => {
              event.preventDefault()
              openHome()
            }}
          >
            Home
          </a>

          <a
            href="#"
            className={`nav-item ${activePage === 'friends' ? 'active' : ''}`}
            onClick={event => {
              event.preventDefault()
              openFriends()
            }}
          >
            Friends
          </a>

          <a href="#"
          className={`nav-item ${activePage === 'dates' ? 'active' : ''}`}
          onClick={event => {
            event.preventDefault()
            openDates()
          }}
        >
          Dates & Countdowns
        </a>

          <a
            href="#"
            className={`nav-item ${activePage === 'groups' ? 'active' : ''}`}
            onClick={event => {
              event.preventDefault()
              openGroups()
            }}
          >
            Groups
          </a>
        </nav>

        

        <div className="sidebar-bottom">
          <a
          href="#"
          className={`nav-item ${activePage === 'settings' ? 'active' : ''}`}
          onClick={event => {
            event.preventDefault()
            openSettings()
          }}
        >
          Settings
        </a>
          <a
            href="https://buymeacoffee.com/zyagci"
            target="_blank"
            rel="noopener noreferrer"
            className="coffee-link"
          >
            Buy me a coffee ☕
          </a>
        </div>
      </aside>
      
      

      <main className="main-content">
        <header className="topbar">
        <span>
          {new Intl.DateTimeFormat('en-US', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }).format(currentTime)}
        </span>
        <div className="profile">Z</div>
      </header>

        {activePage === 'settings' ? (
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
    </div>

    <div className="settings-section">
      <div className="settings-section-heading">
        <h2>Time & display</h2>
        <p>Choose how times and dates appear throughout your world.</p>
      </div>

      <div className="setting-item">
        <div>
          <h3>Clock format</h3>
          <p>Choose between 12-hour and 24-hour time.</p>
        </div>
        <select
          value={timeFormat}
          onChange={event => setTimeFormat(event.target.value)}
        >
          <option value="12">12-hour (3:45 PM)</option>
          <option value="24">24-hour (15:45)</option>
        </select>
      </div>

      <div className="setting-item">
        <div>
          <h3>Date format</h3>
          <p>Choose how dates appear throughout your world.</p>
        </div>
        <select
          value={dateFormat}
          onChange={event => setDateFormat(event.target.value)}
        >
          <option value="day-first">Day first (22 Dec)</option>
          <option value="month-first">Month first (Dec 22)</option>
        </select>
      </div>
    </div>

    <div className="profile-save">
      <button onClick={handleProfileSave} disabled={profileSaving}>
        {profileSaving ? 'Saving...' : 'Save changes'}
      </button>
      {profileError && <p className="profile-error">{profileError}</p>}
      {profileMessage && <p className="profile-message">{profileMessage}</p>}
    </div>
  </section>
) : activePage === 'friends' ? (

  <section className="friends-page">
    <div className="friends-page-heading">
      <div>
        <p className="welcome-note">YOUR CIRCLE</p>
        <h1>Your friends.</h1>
        <p className="welcome-description">
          Everyone you want to keep a little closer.
        </p>
      </div>

      <button className="add-button" onClick={openAddModal}>
        + Add a friend
      </button>
    </div>

    <div className="friend-controls">
      <input
        type="search"
        placeholder="Search people or places..."
        value={searchQuery}
        onChange={event => setSearchQuery(event.target.value)}
      />

      <select
        value={sortOrder}
        onChange={event => setSortOrder(event.target.value)}
      >
        <option value="default">Default order</option>
        <option value="alphabetical">Name (A–Z)</option>
        <option value="recent">Recently added</option>
      </select>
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
            style={{ '--friend-color': friend.color }}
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
                <h3>{friend.name}</h3>
                <p>{friend.city}, {friend.country}</p>
              </div>
              <div className="friend-card-actions">
                  {!friend.isYou && (
                    <button
                      className={`favorite-button ${friend.isFavorite ? 'is-favorite' : ''}`}
                      onClick={event => {
                        event.stopPropagation()
                        toggleFavorite(friend.id)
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
              {getLocalTime(friend.timezone)}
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
) : activePage === 'dates' ? (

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

    <div className="upcoming-list dates-list">
      {upcomingDates.length === 0 ? (
        <div className="upcoming-empty">
          <h3>Nothing coming up just yet.</h3>
          <p>
            Add birthdays and important dates from a friend's profile
            and they will appear here.
          </p>
        </div>
      ) : (
        upcomingDates.map(date => (
          <div
              className="upcoming-item"
              key={`${date.friendId}-${date.id}`}
              onClick={() => setSelectedDate(date)}
              role="button"
              tabIndex={0}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  setSelectedDate(date)
                }
              }}
            >
            <div
              className="upcoming-color"
              style={{ backgroundColor: date.friendColor }}
            />

            <div className="upcoming-details">
              <h3>{date.title}</h3>
              <p>{date.friendName}</p>
            </div>

            <div className="upcoming-date">
              <strong>
                {date.nextDate.toLocaleDateString('en-US', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </strong>

              <span>
                {date.daysUntil === 0
                  ? 'Today!'
                  : date.daysUntil === 1
                    ? 'Tomorrow'
                    : `In ${date.daysUntil} days`}
              </span>
            </div>
          </div>
        ))
      )}
    </div>
  </section>
) : activePage === 'groups' ? (
          selectedGroup ? (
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
                    onClick={() => deleteGroup(selectedGroup)}
                  >
                    Delete group
                  </button>
                </div>
              </div>

              <div className="group-members-heading">
                <div>
                  <h2>Members</h2>
                  <p className="section-subtitle">
                    {groupMembers.length} {groupMembers.length === 1 ? 'person' : 'people'} in this group.
                  </p>
                </div>

                <button
                  className="add-button"
                  onClick={() => openEditGroup(selectedGroup)}
                >
                  + Manage members
                </button>
              </div>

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
                      style={{ '--friend-color': friend.color }}
                      onClick={() => {
                        setActivePage('home')
                        setSelectedFriendId(friend.id)
                      }}
                      onKeyDown={event => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setActivePage('home')
                        setSelectedFriendId(friend.id)
                      }
                    }}
                      role="button"
                      tabIndex={0}
                    >
                      <div className="friend-card-top">
                        <div>
                          <h3>{friend.name}</h3>
                          <p>{friend.city}, {friend.country}</p>
                        </div>
                      <div className="friend-card-actions">
                        {!friend.isYou && (
                          <button
                            className={`favorite-button ${friend.isFavorite ? 'is-favorite' : ''}`}
                            onClick={event => {
                              event.stopPropagation()
                              toggleFavorite(friend.id)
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
                        {getLocalTime(friend.timezone)}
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

              {groups.length === 0 ? (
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
                  {groups.map(group => {
                    const memberCount = friends.filter(friend =>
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
                          <h2>{group.name}</h2>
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
              onClick={() => setSelectedFriendId(null)}
            >
              ← Back to your people
            </button>

            <div
              className="profile-heading"
              style={{ '--friend-color': selectedFriend.color }}
            >
              <div className="profile-identity">
                <span className="profile-location">
                  {selectedFriend.city}, {selectedFriend.country}
                </span>

                <h1>{selectedFriend.name}</h1>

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
                onClick={() => openEditModal(selectedFriend)}
              >
                Edit details
              </button>

              {!selectedFriend.isYou && (
                <button
                  className="profile-remove-button"
                  onClick={() => removeFriend(selectedFriend)}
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
              </section>

              <section className="profile-section">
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
                    value={dateForm.title}
                    onChange={event =>
                      setDateForm({ ...dateForm, title: event.target.value })
                    }
                  />

                  <input
                    type="date"
                    value={dateForm.date}
                    onChange={event =>
                      setDateForm({ ...dateForm, date: event.target.value })
                    }
                  />
                  <input
                    type="time"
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

                  <button type="submit" className="save-button">
                    + Add date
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
      className="see-all"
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
          style={{ '--friend-color': friend.color }}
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
              <h3>{friend.name}</h3>
              <p>{friend.city}, {friend.country}</p>
            </div>

            <div className="friend-card-actions">
              {!friend.isYou && (
                <button
                  className={`favorite-button ${friend.isFavorite ? 'is-favorite' : ''}`}
                  onClick={event => {
                    event.stopPropagation()
                    toggleFavorite(friend.id)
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
            {getLocalTime(friend.timezone)}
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
        <section className="timezone-overview">
          <div className="section-heading">
            <div>
              <h2>Your world, connected.</h2>
              <p className="section-subtitle">
                A little snapshot of your time-zone spread.
              </p>
            </div>
          </div>

          <div className="timezone-stats">
            <div className="timezone-stat">
              <strong>{timezoneStats.zones}</strong>
              <span>Time zones</span>
            </div>

            <div className="timezone-stat">
              <strong>{timezoneStats.ahead}</strong>
              <span>Ahead of you</span>
            </div>

            <div className="timezone-stat">
              <strong>{timezoneStats.behind}</strong>
              <span>Behind you</span>
            </div>

            <div className="timezone-stat">
              <strong>{timezoneStats.same}</strong>
              <span>Same time</span>
            </div>
          </div>
        </section>
            <section className="upcoming-section">
              <div className="section-heading">
                <div>
                  <h2>Coming up</h2>
                  <p className="section-subtitle">
                    Little moments worth remembering.
                  </p>
                </div>
                <a href="#"
                className="see-all"
                onClick={event => {
                  event.preventDefault()
                  openDates()
                }}
              >
                See all dates →
              </a>
              </div>

              <div className="upcoming-list">
                {upcomingDates.length === 0 ? (
                  <div className="upcoming-empty">
                    Nothing coming up just yet.
                  </div>
                ) : (
                  upcomingDates.map(date => (
                    <div
                      className="upcoming-item"
                      key={`${date.friendName}-${date.id}`}
                      onClick={() => setSelectedDate(date)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          setSelectedDate(date)
                        }
                      }}
                    >
                      <div
                        className="upcoming-color"
                        style={{ backgroundColor: date.friendColor }}
                      />

                      <div className="upcoming-details">
                        <h3>{date.title}</h3>
                        <p>{date.friendName}</p>
                      </div>

                      <div className="upcoming-date">
                        <strong>
                          {date.nextDate.toLocaleDateString('en-US', {
                            day: 'numeric',
                            month: 'short',
                          })}
                        </strong>

                        <span>
                          {date.daysUntil === 0
                            ? 'Today!'
                            : date.daysUntil === 1
                              ? 'Tomorrow'
                              : `In ${date.daysUntil} days`}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}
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
    <div className="friend-modal">
      <div className="modal-heading">
        <div>
          <p className="welcome-note">COUNTING DOWN TO</p>
          <h2>{selectedDate.title}</h2>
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
      {/* FRIEND MODAL */}

      {isModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={event => {
            if (event.target === event.currentTarget) closeModal()
          }}
        >
          <div className="friend-modal">
            <div className="modal-heading">
              <div>
                <h2>
                  {editingFriend ? 'Edit friend' : 'Add someone new'}
                </h2>
                <p>
                  {editingFriend
                    ? 'Update their details.'
                    : 'A little closer, no matter the distance.'}
                </p>
              </div>

              <button
                className="modal-close"
                onClick={closeModal}
                aria-label="Close"
              >
                ×
              </button>
            </div>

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
            <label>
              City
              <input
                value={form.city}
                onChange={event =>
                  setForm({
                    ...form,
                    city: event.target.value,
                    country: '',
                    timezone: '',
                  })
                }
                onBlur={handleCityLookup}
                placeholder="e.g. Abu Dhabi"
              />
            </label>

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
                      style={{ '--swatch-color': color }}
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

              <div className="modal-actions">
                <button
                  type="button"
                  className="cancel-button"
                  onClick={closeModal}
                >
                  Cancel
                </button>

                <button type="submit" className="save-button">
                  {editingFriend ? 'Save changes' : 'Add friend'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GROUP MODAL */}

      {isGroupModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={event => {
            if (event.target === event.currentTarget) {
              closeGroupModal()
            }
          }}
        >
          <div className="friend-modal group-modal">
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
                onClick={closeGroupModal}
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
                          style={{ backgroundColor: friend.color }}
                        />

                        <span>{friend.name}</span>
                        <small>{friend.city}</small>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="cancel-button"
                  onClick={closeGroupModal}
                >
                  Cancel
                </button>

                <button type="submit" className="save-button">
                  {editingGroup ? 'Save changes' : 'Create group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  
  )
}

export default App
