import cityTimezones from 'city-timezones'

function normalize(value) {
  return typeof value === 'string'
    ? value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()
    : ''
}

function normalizeCountry(country) {
  const name = normalize(country)
  if (name === 'turkiye') return 'turkey'
  if (name === 'united states of america' || name === 'usa') return 'united states'
  return name
}

function mapPlace({ city, country, timezone }) {
  const countryName = normalizeCountry(country)
  if (!countryName || countryName === 'location unset') return null

  const cityName = normalize(city)
  const candidates = cityTimezones.cityMapping.filter(place =>
    normalizeCountry(place.country) === countryName || normalize(place.iso2) === countryName
  )
  const cityMatches = candidates.filter(place =>
    normalize(place.city) === cityName || normalize(`${place.city}, ${place.province}`) === cityName
  )
  const matchingZone = cityMatches.filter(place => place.timezone === timezone)
  const available = matchingZone.length ? matchingZone : cityMatches.length ? cityMatches : candidates
  return available.reduce((largest, place) => !largest || place.pop > largest.pop ? place : largest, null)
}

function mapPoint(place) {
  if (!place || !Number.isFinite(place.lat) || !Number.isFinite(place.lng)) return null
  const x = Math.min(98, Math.max(2, (place.lng + 180) / 360 * 100))
  const y = Math.min(96, Math.max(4, (84 - place.lat) / 135 * 100))
  return { key: `${Math.round(x)}:${Math.round(y)}`, x, y }
}

export function friendMapMarkers(friends, accountLocation) {
  const markers = new Map()

  for (const friend of friends) {
    if (friend.isYou) continue
    const point = mapPoint(mapPlace(friend))
    if (!point) continue

    if (!markers.has(point.key)) markers.set(point.key, { ...point, names: [] })
    markers.get(point.key).names.push(friend.name)
  }

  const accountPoint = accountLocation?.city && mapPoint(mapPlace(accountLocation))
  const result = [...markers.values()]
  if (accountPoint) {
    result.push({
      ...accountPoint,
      key: 'account-location',
      names: ['You’re here!'],
      isYou: true,
      overlapsFriend: markers.has(accountPoint.key),
    })
  }
  return result
}
