// What the admin shows for an address it does not have, or for a page that is not there any more (admin-not-found.html):
// the big 404, what happened, and the way back to the dashboard. Beside the menu for a person who is signed in, the whole
// page for anyone else.
import { Button } from "oks-ui";
import { AdminMessage } from "./admin-frame";

const DASHBOARD = "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z";

export default function AdminNotFound() {
  return (
    <AdminMessage
      title="This page does not exist"
      art={
        <p className="oks-msg-code" aria-hidden="true">
          404
        </p>
      }
    >
      <title>Page not found</title>
      <p>The address may be wrong, or what was here has been removed.</p>
      <div className="oks-msg-actions">
        <Button
          color="primary"
          href="/admin"
          startContent={
            <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className="oks-msg-icon">
              <path d={DASHBOARD} />
            </svg>
          }
        >
          Go to the dashboard
        </Button>
      </div>
    </AdminMessage>
  );
}
