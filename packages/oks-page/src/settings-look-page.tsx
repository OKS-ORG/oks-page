// Settings › Look of the site moved to Themes › Customise (step 310): the old address leads there.
import { redirect } from "next/navigation";

export const metadata = { title: "Customise", robots: { index: false } };

export default function LookSettingsPage(): never {
  redirect("/admin/themes/customise");
}
