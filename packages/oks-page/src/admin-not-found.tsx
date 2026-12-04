// What the admin shows for an address it does not have, or for a page that is not there any more: beside the menu for a
// person who is signed in, as the admin's one card for anyone else.
import { AdminMessage } from "./admin-frame";

export default function AdminNotFound() {
  return (
    <AdminMessage title="This page does not exist">
      <title>Page not found</title>
      <p>The address may be wrong, or what was here has been removed.</p>
      <div className="oks-entry-go">
        <a className="oks-link-button oks-link-main" href="/admin">
          Go to the dashboard
        </a>
      </div>
    </AdminMessage>
  );
}
