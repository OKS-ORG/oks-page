// /api/admin/attention: what the header's bell lists (the founder's choice, 11 December 2026). The same lines as the
// dashboard's "Needs attention" card (what is broken, what is missing, setup steps left, comments and entries waiting), and a
// line for updates that are ready. Each person sees only what their role may act on.
//   GET  { items: NeedItem[] }
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { reply } from "./api-entries";
import type { NeedItem } from "./dashboard-needs";
import { loadDashboard, type DashboardData } from "./dashboard-data";

/** The dashboard's lines, and one for updates when no line says it yet. */
export function attentionItems(data: Pick<DashboardData, "needs" | "system">): NeedItem[] {
  const items = [...data.needs];
  const system = data.system;
  if (!system || items.some((n) => n.key === "health:updates-waiting")) return items;
  const plugins = system.pluginUpdates;
  if (system.core === "behind" || plugins > 0)
    items.push({
      key: "updates",
      kind: "info",
      icon: "refresh",
      title:
        system.core === "behind"
          ? "A new version is ready"
          : `${plugins} ${plugins === 1 ? "plug-in update is" : "plug-in updates are"} ready`,
      text: "See what is new, and update when you are ready.",
      action: "Open",
      href: "/admin/tools/updates",
    });
  return items;
}

export async function GET() {
  const me = await signedInMember();
  if (!me) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const actor = await actorOf(me);
  const data = await loadDashboard(me.siteId, {
    userId: me.user.id,
    canManageSettings: actor.can("settings.manage"),
    canModerate: actor.can("comments.moderate"),
    canEditAny: actor.can("content.edit_any"),
    canReadPrivate: actor.can("content.read_private"),
  });
  return NextResponse.json(
    { items: attentionItems(data) },
    { headers: { "cache-control": "no-store" } },
  );
}
