"use client";
// The kind's mark is drawn only: the line under the name says it in words.
// The grid view of the library (media-library.html): a tile for each file with its picture (or a mark for its kind), a
// warning on a picture with no description, its name and a line of what it is. Pressing a tile opens the panel.
// oks-ui's MediaLibrary part has no room for that warning (docs handoff/oks-ui-requests.md), so the tiles are oks cards.
import { Card } from "oks-ui";
import type { MediaItem } from "./media-client";
import { MediaIcon } from "./media-icons";
import { isPicture, lacksDescription, tileLine, typeName } from "./media-words";

/** The smallest made size that still looks sharp in a tile; the file itself until the sizes exist. */
export const smallPicture = (item: MediaItem): string =>
  item.variants.find((v) => v.width === 320 && v.format === "webp")?.url ?? item.url;

function Face({ item }: { item: MediaItem }) {
  if (isPicture(item)) return <img src={smallPicture(item)} alt="" loading="lazy" />;
  if (item.mimeType.startsWith("video/"))
    return (
      <span className="oks-tile-kind" aria-hidden="true" data-kind="video">
        <MediaIcon name="film" />
      </span>
    );
  if (item.mimeType.startsWith("audio/"))
    return (
      <span className="oks-tile-kind" aria-hidden="true" data-kind="sound">
        <MediaIcon name="sound" />
      </span>
    );
  return (
    <span className="oks-tile-kind" aria-hidden="true" data-kind="document">
      <MediaIcon name="document" />
      <b>{typeName(item.mimeType)}</b>
    </span>
  );
}

export function MediaGrid({
  items,
  selected,
  onPress,
}: {
  items: MediaItem[];
  selected: string | null;
  onPress: (id: string) => void;
}) {
  return (
    <ul className="oks-library-grid" aria-label="Files">
      {items.map((item) => (
        <li key={item.id}>
          <Card
            isPressable
            fullWidth
            className="oks-tile"
            aria-pressed={selected === item.id}
            onPress={() => onPress(item.id)}
          >
            <span className="oks-tile-picture">
              <Face item={item} />
              {item.mimeType.startsWith("video/") ? (
                <span className="oks-tile-badge">Video</span>
              ) : null}
              {lacksDescription(item) ? (
                <span className="oks-tile-warn" title="No description">
                  <MediaIcon name="warn" />
                </span>
              ) : null}
            </span>
            <span className="oks-tile-name">{item.fileName}</span>
            <span className="oks-tile-meta">
              {tileLine(item)}
              {lacksDescription(item) ? (
                <span className="oks-sr-only"> · No description</span>
              ) : null}
            </span>
          </Card>
        </li>
      ))}
    </ul>
  );
}
