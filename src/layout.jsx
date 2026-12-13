import { SiteHeader } from './site-header.jsx';

export function Layout({ children, total, soundEnabled, onSound, onFollow }) {
  return (
    <>
      <SiteHeader total={total} soundEnabled={soundEnabled} onSound={onSound} onFollow={onFollow} />
      <main className="shell workspace">{children}</main>
    </>
  );
}
