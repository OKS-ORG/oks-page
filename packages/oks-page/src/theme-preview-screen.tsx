"use client";
// The preview of a theme on the site's own pages: a page to look at and a width (desktop, tablet, phone). The page is shown
// in a frame, so the width really changes how the theme lays it out.
import { ScreenHead } from "@oks-page/admin";
import { Button, SelectField } from "oks-ui";
import { useState } from "react";

export interface PreviewPage {
  slug: string;
  title: string;
  post: boolean;
}

const WIDTHS = [
  { key: "desktop", label: "Desktop", width: "100%" },
  { key: "tablet", label: "Tablet", width: "768px" },
  { key: "phone", label: "Phone", width: "390px" },
] as const;

export function ThemePreviewScreen({
  themeId,
  themeName,
  isActive,
  pages,
}: {
  themeId: string;
  themeName: string;
  isActive: boolean;
  pages: PreviewPage[];
}) {
  const [slug, setSlug] = useState(pages[0]?.slug ?? "");
  const [width, setWidth] = useState<(typeof WIDTHS)[number]["key"]>("desktop");
  const chosen = WIDTHS.find((w) => w.key === width)!;
  const src = `/admin/themes/${encodeURIComponent(themeId)}/preview/frame${slug ? `?page=${encodeURIComponent(slug)}` : ""}`;
  return (
    <>
      <ScreenHead
        title={`Try ${themeName}`}
        subtitle={
          isActive
            ? `This is how your pages look now with ${themeName}.`
            : `This is how your own pages would look with ${themeName}. Your site does not change: ${themeName} is not in use.`
        }
        actions={
          <Button variant="bordered" href="/admin/settings/themes">
            Back to the themes
          </Button>
        }
      />
      <div className="oks-preview-bar">
        {pages.length > 0 ? (
          <SelectField
            native
            placeholderOption={null}
            id="preview-page"
            label="Page to look at"
            value={slug}
            onChange={(value) => setSlug(String(value))}
            options={pages.map((p) => ({
              value: p.slug,
              label: p.post ? `Post: ${p.title}` : p.title,
            }))}
          />
        ) : null}
        <div role="group" aria-label="Screen width" className="oks-row-actions">
          {WIDTHS.map((w) => (
            <Button
              key={w.key}
              aria-pressed={w.key === width}
              color={w.key === width ? "primary" : "default"}
              variant={w.key === width ? "solid" : "bordered"}
              onPress={() => setWidth(w.key)}
            >
              {w.label}
            </Button>
          ))}
        </div>
      </div>
      <div className="oks-preview-frame">
        <iframe
          key={`${slug}`}
          title={`${themeName} on your pages, ${chosen.label.toLowerCase()} width`}
          src={src}
          style={{ inlineSize: chosen.width }}
        />
      </div>
    </>
  );
}
