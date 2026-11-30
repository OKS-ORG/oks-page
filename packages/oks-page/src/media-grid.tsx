"use client";
// The grid view of the library (its board): a tile for each file with its picture, name, size and measures, and
// "No description" on a picture that says nothing to someone who cannot see it. Pressing a tile opens the panel.
// oks-ui's MediaLibrary part has no room for that mark (docs handoff/oks-ui-requests.md), so the tiles are oks cards.
import { Card, Chip } from "oks-ui";
import type { MediaItem } from "./media-client";
import { isPicture, lacksDescription, tileLine, typeName } from "./media-words";

/** The smallest made size that still looks sharp in a tile; the file itself until the sizes exist. */
export const smallPicture = (item: MediaItem): string =>
  item.variants.find((v) => v.width === 320 && v.format === "webp")?.url ?? item.url;

const mark = (item: MediaItem): string =>
  item.mimeType.startsWith("video/") ? "▶" : typeName(item.mimeType);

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
              {isPicture(item) ? (
                <img src={smallPicture(item)} alt="" loading="lazy" />
              ) : (
                <span aria-hidden="true">{mark(item)}</span>
              )}
            </span>
            <span className="oks-tile-name">{item.fileName}</span>
            <span className="oks-tile-meta">{tileLine(item)}</span>
            {lacksDescription(item) ? (
              <Chip size="sm" variant="soft" color="warning" className="oks-tile-mark">
                No description
              </Chip>
            ) : null}
          </Card>
        </li>
      ))}
    </ul>
  );
}
