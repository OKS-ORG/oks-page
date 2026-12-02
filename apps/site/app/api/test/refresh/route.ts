// Test builds only: refresh cached pages the way a publish does.
import { revalidatePath, revalidateTag } from "next/cache";
import { refreshTags } from "oks-page/refresh-cache";

export async function POST(request: Request) {
  if (!process.env["OKS_TEST"]) return new Response("Not found", { status: 404 });
  const { tag, mode, path } = (await request.json()) as {
    tag?: string;
    mode?: "max" | "expire0";
    path?: string;
  };
  // "expire0" is what every save in the site does (refresh-cache.ts).
  if (tag) {
    if (mode === "expire0") refreshTags(tag);
    else revalidateTag(tag, "max");
  }
  if (path) revalidatePath(path);
  return Response.json({ ok: true });
}
