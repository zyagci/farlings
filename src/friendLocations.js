import cityTimezones from 'city-timezones'

const normalize = value => value?.trim().toLowerCase() || ''
const byPopulation = (a, b) => (b.pop || 0) - (a.pop || 0)

function groupPlaces(places, getKey) {
  const groups = new Map()
  for (const place of places) {
    const key = getKey(place)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(place)
  }
  return groups
}

function cityOptions(matches, includeState = false) {
  const seen = new Set()
  return [...matches].sort(byPopulation).flatMap(place => {
    const key = [place.city, place.province, place.country, place.timezone].join('|')
    if (seen.has(key) || !place.timezone) return []
    seen.add(key)
    return [{
      key,
      label: [...new Set([place.city, place.province, place.country].filter(Boolean))].join(', '),
      city: includeState && place.province ? `${place.city}, ${place.province}` : place.city,
      country: place.country,
      timezone: place.timezone,
    }]
  })
}

export function findFriendLocations(input) {
  const query = normalize(input)
  if (query.length < 2) return []

  const cities = cityOptions(cityTimezones.lookupViaCity(query))
  const stateCities = cityTimezones.cityMapping.filter(place =>
    place.timezone && (normalize(place.province) === query
      || (place.iso2 === 'US' && normalize(place.state_ansi) === query))
  )

  if (stateCities.length) {
    const states = groupPlaces(stateCities, place => `${place.iso2}|${place.province}`)
    const stateOptions = [...states.values()].flatMap(places => {
      const zones = groupPlaces(places, place => place.timezone)
      const [first] = places
      if (zones.size === 1) {
        return [{
          key: `state|${first.iso2}|${first.province}`,
          label: `${first.province}, ${first.country}`,
          city: first.province,
          country: first.country,
          timezone: first.timezone,
        }]
      }

      // Offer a representative city for each time zone in a state that spans several.
      return cityOptions([...zones.values()].map(zone => [...zone].sort(byPopulation)[0]), true)
    })
    return [...stateOptions, ...cities].slice(0, 8)
  }

  if (cities.length) return cities.slice(0, 8)
  const combined = query.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()
  return combined.length >= 2
    ? cityOptions(cityTimezones.findFromCityStateProvince(combined), true).slice(0, 8)
    : []
}
