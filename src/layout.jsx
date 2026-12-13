import { SiteHeader } from './site-header.jsx';

export function Layout({ children, ...header }) {
  return (
    <>
      <SiteHeader {...header} />
      <main className="shell workspace">{children}</main>
    </>
  );
}
