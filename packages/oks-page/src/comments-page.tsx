// /admin/comments, the address of this screen before step 303: it forwards to /admin/inbox, keeping what follows the "?".
import { forwardPage, FORWARD_METADATA } from "./forward-page";

export const metadata = FORWARD_METADATA;
export default forwardPage("/admin/inbox");
