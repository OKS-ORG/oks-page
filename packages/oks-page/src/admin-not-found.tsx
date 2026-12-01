// What the admin shows for an address it does not have, or for a page that is not there any more.
export default function AdminNotFound() {
  return (
    <main>
      <title>Page not found</title>
      <h1>This page does not exist</h1>
      <p>The address may be wrong, or what was here has been removed.</p>
      <div className="oks-entry-go">
        <a className="oks-link-button oks-link-main" href="/admin">
          Go to the dashboard
        </a>
      </div>
    </main>
  );
}
