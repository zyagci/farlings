import { useEffect, useRef, useState } from 'react'

import InviteNotifications from './InviteNotifications'

const pages = [
  ['home', 'Home'],
  ['friends', 'Friends'],
  ['dates', 'Dates & Countdowns'],
  ['groups', 'Groups'],
]

export default function DashboardNavigation({
  userId, onFriendInvites, page, onNavigate, collapsed, onToggleSidebar, name, username, initial, dateLabel,
  darkMode, onToggleDarkMode, onSignOut, signingOut, signOutDisabled,
}) {
  const [accountOpen, setAccountOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const account = useRef(null)
  const avatar = useRef(null)
  const drawer = useRef(null)

  useEffect(() => {
    if (!accountOpen) return

    function dismissOutside(event) {
      if (!account.current?.contains(event.target)) setAccountOpen(false)
    }

    function dismissWithEscape(event) {
      if (event.key !== 'Escape') return
      setAccountOpen(false)
      avatar.current?.focus()
    }

    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    document.addEventListener('keydown', dismissWithEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
      document.removeEventListener('keydown', dismissWithEscape)
    }
  }, [accountOpen])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 761px)')
    function closeOnDesktop(event) {
      if (event.matches && drawer.current?.open) drawer.current.close()
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  function navigate(nextPage) {
    if (drawer.current.open) drawer.current.close()
    setAccountOpen(false)
    onNavigate(nextPage)
  }

  function openDrawer() {
    setAccountOpen(false)
    drawer.current.showModal()
    setDrawerOpen(true)
  }

  function navigationLinks(className = '') {
    return (
      <nav className={`navigation ${className}`} aria-label="Main navigation">
        {pages.map(([id, label]) => (
          <button type="button" key={id} className={`nav-item ${id === page ? 'active' : ''}`}
            aria-current={id === page ? 'page' : undefined} data-label={label} onClick={() => navigate(id)}>
            <span className={`dashboard-nav-icon dashboard-icon-${id}`} aria-hidden="true" />
            <span className="dashboard-nav-label">{label}</span>
          </button>
        ))}
      </nav>
    )
  }

  return (
    <>
      <header className="dashboard-chrome">
        <div className="dashboard-nav-leading">
          <button type="button" className="dashboard-icon dashboard-hamburger dashboard-mobile-toggle"
            aria-label="Open navigation" aria-expanded={drawerOpen} aria-controls="dashboard-drawer" onClick={openDrawer}>
            <span aria-hidden="true" />
          </button>
          <button type="button" className="dashboard-brand dashboard-header-brand" onClick={() => navigate('home')}>farlings</button>
          <button type="button" className="dashboard-icon dashboard-hamburger dashboard-desktop-toggle"
            aria-expanded={!collapsed} aria-controls="dashboard-desktop-nav"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={onToggleSidebar}>
            <span aria-hidden="true" />
          </button>
        </div>
        <div ref={account} className="dashboard-account">
          <InviteNotifications userId={userId} onFriends={() => { setAccountOpen(false); onFriendInvites() }} onGroups={() => navigate('groups')} />
          <button ref={avatar} type="button" className="profile" aria-label="Account options"
            aria-expanded={accountOpen} aria-controls="dashboard-account-options"
            onClick={() => setAccountOpen(open => !open)}>{initial}</button>
          <div id="dashboard-account-options" className="profile-menu-options dashboard-account-options" hidden={!accountOpen}>
            <div className="dashboard-identity">
              <strong>{name || 'Your account'}</strong>
              {username && <span>@{username}</span>}
              <span className="dashboard-menu-date">{dateLabel}</span>
            </div>
            <button type="button" className="dashboard-menu-action" onClick={() => navigate('settings')}>Settings</button>
            <div className="dashboard-theme-row">
              <span>Dark mode</span>
              <button type="button" className="theme-toggle" aria-label="Dark mode" aria-pressed={darkMode}
                onClick={onToggleDarkMode}>
                <span className="theme-swatch theme-swatch-light" aria-hidden="true" />
                <span className="theme-swatch theme-swatch-dark" aria-hidden="true" />
              </button>
            </div>
            <a className="dashboard-menu-action" href="https://buymeacoffee.com/zyagci" target="_blank" rel="noopener noreferrer"
              onClick={() => setAccountOpen(false)}>Buy me a coffee</a>
            <div className="dashboard-sign-out">
              <button type="button" className="dashboard-menu-action" disabled={signOutDisabled}
                onClick={onSignOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button>
            </div>
          </div>
        </div>
      </header>

      <aside id="dashboard-desktop-nav" className="sidebar dashboard-sidebar">
        {navigationLinks('dashboard-desktop-links')}
      </aside>

      <dialog ref={drawer} id="dashboard-drawer" className="dashboard-drawer" aria-labelledby="dashboard-drawer-title"
        onClose={() => setDrawerOpen(false)}
        onClick={event => {
          if (event.target === event.currentTarget) drawer.current.close()
        }}>
        <div className="dashboard-drawer-inner">
          <div className="dashboard-drawer-heading">
            <span id="dashboard-drawer-title" className="dashboard-brand">farlings</span>
            <button type="button" className="dashboard-icon dashboard-close" aria-label="Close navigation"
              onClick={() => drawer.current.close()}>×</button>
          </div>
          {navigationLinks()}
        </div>
      </dialog>
    </>
  )
}
