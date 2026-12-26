import { useState } from 'react'

export default function FriendsMap({ markers, onHome, onFriends }) {
  const [selected, setSelected] = useState(null)

  return (
    <section className="friends-map-page" aria-labelledby="friends-map-heading">
      <button type="button" className="cancel-button friends-map-back" onClick={onHome}>← Back to Home</button>
      <header className="friends-map-heading">
        <div>
          <h1 id="friends-map-heading">Your friends on the map</h1>
          <p className="section-subtitle">Locations are approximate. Hover, focus, or tap a dot to see names.</p>
        </div>
        <button type="button" className="add-button" onClick={onFriends}>View all friends</button>
      </header>
      <div className="friends-map">
        <img src={`${import.meta.env.BASE_URL}friends-world-map.webp`} alt="" width="1080" height="405" />
        {markers.map(({ key, x, y, names, isYou, overlapsFriend }) => (
          <button
            type="button"
            key={key}
            className="friends-map-marker"
            data-own-location={isYou || undefined}
            data-overlaps-friend={overlapsFriend || undefined}
            style={{ left: `${x}%`, top: `${y}%`, '--map-label-shift': x < 20 ? '0%' : x > 80 ? '-100%' : '-50%' }}
            aria-label={names.join(', ')}
            aria-pressed={selected === key}
            onClick={() => setSelected(current => current === key ? null : key)}
            onKeyDown={event => {
              if (event.key === 'Escape') {
                setSelected(null)
                event.currentTarget.blur()
              }
            }}
          >
            <span className="friends-map-tooltip" aria-hidden="true">{names.join(', ')}</span>
          </button>
        ))}
      </div>
      {markers.some(marker => marker.isYou) && (
        <p className="friends-map-own-legend"><span aria-hidden="true" /> You’re here!</p>
      )}
      {!markers.some(marker => !marker.isYou) && (
        <p className="section-subtitle">Friends appear here when they share a country or you save a location for them.</p>
      )}
    </section>
  )
}
