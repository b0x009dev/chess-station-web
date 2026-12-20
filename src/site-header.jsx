export function SiteHeader({ total, soundEnabled = true, onSound, onFollow, themeControl }) {
  return (
    <header className="site-header">
      <div className="shell header-inner">
        <a className="wordmark" href="#/" onClick={onFollow}>
          <span className="wordmark-icon" aria-hidden="true" />
          <span className="wordmark-labels">
            <span className="header-label">ChessStation</span>
            <span id="catalog-total" className="catalog-total" hidden={!total}>{total}</span>
          </span>
        </a>
        <div className="header-actions">
          <nav aria-label="Main navigation">
            <a className="nav-link" href="#/" onClick={onFollow}><span className="header-label">Games</span></a>
          </nav>
          <div id="dock-header-control" />
          {themeControl}
          <button type="button" className="sound-toggle" id="sound-toggle" onClick={onSound} aria-label="Move sounds" aria-pressed={soundEnabled} title={soundEnabled ? 'Mute move sounds' : 'Unmute move sounds'}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 10h3l5-4v12l-5-4H4z" />
              <path className="sound-waves" d="M15 9a4 4 0 0 1 0 6m2.5-8a7 7 0 0 1 0 10" />
              <path className="sound-slash" d="M4 4l16 16" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
