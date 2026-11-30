"use client";
// The list view of the library (its board): file, description, type, size, where it is used and when it came. Ticked
// files can be moved to a folder together; pressing a file's name opens the panel.
import { Button, Card, Chip, Table, type TableColumn } from "oks-ui";
import { listWhen } from "./list-words";
import type { MediaItem } from "./media-client";
import { smallPicture } from "./media-grid";
import {
  describedAs,
  isPicture,
  lacksDescription,
  shapeWords,
  sizeWords,
  typeName,
  usedWords,
} from "./media-words";

type Row = MediaItem & Record<string, unknown>;

export function MediaList({
  items,
  ticked,
  onTick,
  onPress,
  timeZone,
}: {
  items: MediaItem[];
  ticked: string[];
  onTick: (ids: string[]) => void;
  onPress: (id: string) => void;
  timeZone: string | undefined;
}) {
  const columns: TableColumn<Row>[] = [
    {
      key: "fileName",
      header: "File",
      render: (item) => (
        <Button variant="ghost" className="oks-library-file" onPress={() => onPress(item.id)}>
          {isPicture(item) ? (
            <img className="oks-list-thumb" src={smallPicture(item)} alt="" loading="lazy" />
          ) : (
            <span className="oks-list-thumb" aria-hidden="true" />
          )}
          <span>
            <span className="oks-tile-name">{item.fileName}</span>
            <span className="oks-tile-meta">{shapeWords(item)}</span>
          </span>
        </Button>
      ),
    },
    {
      key: "description",
      header: "Description",
      render: (item) =>
        lacksDescription(item) ? (
          <Chip size="sm" variant="soft" color="warning">
            No description yet
          </Chip>
        ) : (
          describedAs(item) || "Not written yet"
        ),
    },
    { key: "mimeType", header: "Type", render: (item) => typeName(item.mimeType) },
    { key: "sizeBytes", header: "Size", render: (item) => sizeWords(item.sizeBytes) },
    { key: "usedIn", header: "Used in", render: (item) => usedWords(item.usedIn ?? []) },
    {
      key: "createdAt",
      header: "Uploaded",
      // The list is only drawn in the browser (the page itself comes as the grid), so the browser's clock is safe.
      render: (item) => listWhen(item.createdAt, Date.now(), timeZone),
    },
  ];
  return (
    <Card className="oks-list">
      <div className="oks-list-scroll">
        <Table
          aria-label="Files"
          removeWrapper
          columns={columns}
          rows={items as Row[]}
          getRowKey={(item) => item.id}
          selectionMode="multiple"
          selectedKeys={ticked}
          onSelectionChange={(keys) => onTick([...keys].map(String))}
        />
      </div>
    </Card>
  );
}
