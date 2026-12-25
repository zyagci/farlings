export function mapFriend(friend) {
  return {
    id: friend.id,
    legacyId: friend.legacy_id,
    name: friend.name,
    city: friend.city,
    country: friend.country,
    timezone: friend.timezone,
    color: friend.color,
    isFavorite: friend.is_favorite,
    notes: friend.friend_notes?.[0]?.content || '',
    dates: (friend.friend_dates || []).map(mapFriendDate),
  }
}

export function mapFriendDate(date) {
  return {
    id: date.id,
    legacyId: date.legacy_id,
    title: date.title,
    date: date.date,
    time: date.time,
    recurring: date.recurring,
    isBirthday: date.is_birthday,
  }
}

// Compare snapshots independently of the order returned by Postgres.
export function snapshot(data) {
  return JSON.stringify(data, (_, value) => Array.isArray(value)
    ? [...value].sort((a, b) => String(a.id ?? a).localeCompare(String(b.id ?? b)))
    : value)
}

export async function saveFriend(client, owner, previous, fields) {
  const table = client.from('friends')
  const query = typeof previous?.id === 'string'
    ? table.update(fields).eq('owner_id', owner).eq('id', previous.id)
    : table.insert({ ...fields, owner_id: owner, is_favorite: !!previous?.isFavorite })
  const { data, error } = await query
    .select('id, legacy_id, name, city, country, timezone, color, is_favorite')
    .single()
  if (error) throw error
  return mapFriend(data)
}

export async function deleteFriend(client, owner, id) {
  // Numeric IDs belong to unsynced local friends.
  if (typeof id !== 'string') return
  const { error } = await client.from('friends').delete()
    .eq('owner_id', owner).eq('id', id).select('id').single()
  if (error) throw error
}

// Apply the same change to the server snapshot and local draft separately.
// Only the draft can contain a numeric friend ID or unsaved notes and dates.
export function changeFriends(friends, id, saved) {
  if (!saved) return friends.filter(friend => friend.id !== id)
  if (!friends.some(friend => friend.id === id)) return [...friends, saved]
  return friends.map(friend => friend.id === id
    ? { ...friend, id: saved.id, legacyId: saved.legacyId, name: saved.name,
        city: saved.city, country: saved.country, timezone: saved.timezone, color: saved.color }
    : friend)
}

export function changeMemberships(groups, id, saved) {
  if (id == null || id === saved?.id) return groups
  return groups.map(group => ({
    ...group,
    memberIds: saved
      ? group.memberIds.map(member => member === id ? saved.id : member)
      : group.memberIds.filter(member => member !== id),
  }))
}
