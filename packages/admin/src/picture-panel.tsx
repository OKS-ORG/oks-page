// The Content tab of a picture in the page builder (step 335, board builder-photo): the file with Replace and Crop,
// its description, decoration, shape, focus point, caption and link. Replace opens the site's Media; Crop makes a
// cropped copy in Media and the original stays. The same on every screen size.
import { PICTURE_SHAPES, pictureShape, readFocus } from "@oks-page/content-safety";
import { Button, Checkbox, SegmentedControl, TextAreaField, TextField } from "oks-ui";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Modal } from "./modal.js";

/** A file of the site's Media, as the panel shows it. */
export interface PictureFile {
  id: string;
  name: string;
  width: number | null;
  height: number | null;
  size: number;
  /** Whether it can be cropped (a photo, not an SVG or an animation). */
  croppable: boolean;
}
/** A part of a picture, in fractions of its width and height. */
export interface CropBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** What the site gives the builder to work with pictures. */
export interface PictureServices {
  /** Opens Media; calls back with the chosen picture's address and its description there. */
  choose: (done: (url: string, alt: string) => void) => void;
  /** Puts a dropped file into Media and gives its address. */
  upload: (file: File) => Promise<string>;
  /** The Media file behind an address, or null for a picture from elsewhere. */
  describe: (url: string) => Promise<PictureFile | null>;
  /** Makes a cropped copy in Media and gives the copy's address. */
  crop: (file: PictureFile, box: CropBox) => Promise<string>;
}

const SHAPE_LABELS: Record<string, string> = { tall: "Tall", square: "Square", wide: "Wide" };
/** Width over height of each shape. */
const SHAPE_RATIO: Record<string, number> = { tall: 4 / 5, square: 1, wide: 16 / 9 };

const kb = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** The name a person gave the file: a stored file's address starts with its id ("<id>-name.jpg"). */
function fileNameOf(url: string): string {
  const last = decodeURIComponent(url.split("?")[0]!.split("/").pop() ?? "");
  return last.replace(/^[0-9A-HJKMNP-TV-Z]{26}-/, "");
}

export function PicturePanel({
  props,
  setProp,
  services,
  ask,
}: {
  props: Record<string, unknown>;
  setProp: (key: string, value: unknown) => void;
  services?: PictureServices | undefined;
  /** A request from the picture's tools on the page: open the crop window, or go to the description. */
  ask?: { kind: "crop" | "describe"; n: number } | null;
}) {
  const src = typeof props["src"] === "string" ? props["src"] : "";
  const [file, setFile] = useState<PictureFile | null>(null);
  const [cropping, setCropping] = useState(false);
  const [busy, setBusy] = useState("");
  const describeRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    let live = true;
    if (!src || !services) return;
    void services.describe(src).then((found) => {
      if (live) setFile(found);
    });
    return () => {
      live = false;
    };
  }, [src, services]);
  const shown = file && src ? file : null;
  // A request from the picture's tools on the page: the crop window opens for a new request only.
  const [seenAsk, setSeenAsk] = useState(ask?.n ?? 0);
  if (ask && ask.n !== seenAsk) {
    setSeenAsk(ask.n);
    if (ask.kind === "crop") {
      if (shown?.croppable) setCropping(true);
      else setBusy("Only photos from your Media can be cropped (JPEG, PNG, WebP or AVIF).");
    }
  }
  useEffect(() => {
    if (ask?.kind === "describe") describeRef.current?.focus();
  }, [ask]);

  const replace = () =>
    services?.choose((url, alt) => {
      setProp("src", url);
      if (alt && !props["alt"]) setProp("alt", alt);
    });
  const decorative = props["decorative"] === true;
  const shape = pictureShape(props["shape"]);
  const focus = readFocus(props["focus"]) ?? { x: 50, y: 50 };

  return (
    <div className="oks-pic">
      {src ? (
        <div className="oks-pic-file">
          {/* eslint-disable-next-line @next/next/no-img-element -- a file of the site's Media, shown as it is */}
          <img src={src} alt="" />
          <div>
            <b>{shown?.name ?? fileNameOf(src)}</b>
            <span>
              {shown
                ? [
                    shown.width && shown.height ? `${shown.width} × ${shown.height}` : "",
                    kb(shown.size),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Not from your Media"}
            </span>
            <div className="oks-pic-file-tools">
              <Button size="sm" variant="bordered" isDisabled={!services} onPress={replace}>
                Replace
              </Button>
              <Button
                size="sm"
                variant="bordered"
                isDisabled={!shown?.croppable}
                onPress={() => setCropping(true)}
              >
                Crop
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="oks-pic-none">
          <Button color="primary" isDisabled={!services} onPress={replace}>
            Choose a picture
          </Button>
          <p>Or drop a picture file on the page.</p>
        </div>
      )}
      {busy ? <p role="status">{busy}</p> : null}
      <TextAreaField
        ref={describeRef}
        label="Description"
        rows={2}
        placeholder="What does the photo show?"
        value={decorative ? "" : String(props["alt"] ?? "")}
        disabled={decorative}
        description="Read out to people who can't see the photo, and used by search engines."
        onChange={(value) => setProp("alt", value)}
      />
      <Checkbox isSelected={decorative} onChange={(next) => setProp("decorative", next)}>
        It&rsquo;s only decoration
      </Checkbox>
      <div className="oks-pic-row">
        <span className="oks-mo-label">Shape</span>
        <SegmentedControl
          aria-label="Shape"
          size="sm"
          fullWidth
          options={[
            { value: "original", label: "Original" },
            ...PICTURE_SHAPES.map((s) => ({ value: s, label: SHAPE_LABELS[s]! })),
          ]}
          value={shape || "original"}
          onChange={(value) => setProp("shape", value === "original" ? undefined : value)}
        />
      </div>
      {src ? (
        <div className="oks-pic-row">
          <span className="oks-mo-label">Focus point</span>
          <FocusPoint
            src={src}
            focus={focus}
            onChange={(next) => setProp("focus", next.x === 50 && next.y === 50 ? undefined : next)}
          />
          <small className="oks-pic-hint">
            Drag the dot onto what matters. It stays in view on every screen size.
          </small>
        </div>
      ) : null}
      <TextField
        label="Caption"
        placeholder="Optional"
        value={String(props["caption"] ?? "")}
        onChange={(value) => setProp("caption", value)}
      />
      <TextField
        label="Link"
        placeholder="Optional"
        value={String(props["href"] ?? "")}
        onChange={(value) => setProp("href", value.trim())}
      />
      {cropping && shown && services ? (
        <CropWindow
          src={src}
          file={shown}
          startShape={shape}
          onClose={() => setCropping(false)}
          onCrop={async (box) => {
            setBusy("Making a cropped copy…");
            try {
              const url = await services.crop(shown, box);
              setProp("src", url);
              setCropping(false);
              setBusy("");
            } catch (error) {
              setBusy(error instanceof Error ? error.message : "The picture could not be cropped.");
            }
          }}
        />
      ) : null}
    </div>
  );
}

/** The picture with a dot: drag it, or move it with the arrow keys. */
function FocusPoint({
  src,
  focus,
  onChange,
}: {
  src: string;
  focus: { x: number; y: number };
  onChange: (focus: { x: number; y: number }) => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<{ x: number; y: number } | null>(null);
  const at = live ?? focus;
  const pointAt = (event: ReactPointerEvent) => {
    const r = area.current?.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) return at;
    return {
      x: Math.round(Math.min(100, Math.max(0, ((event.clientX - r.left) / r.width) * 100))),
      y: Math.round(Math.min(100, Math.max(0, ((event.clientY - r.top) / r.height) * 100))),
    };
  };
  const keys = (event: ReactKeyboardEvent) => {
    const step = event.shiftKey ? 10 : 2;
    const move: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const d = move[event.key];
    if (!d) return;
    event.preventDefault();
    onChange({
      x: Math.min(100, Math.max(0, focus.x + d[0])),
      y: Math.min(100, Math.max(0, focus.y + d[1])),
    });
  };
  // Drawn as SVG, so the picture and the dot are placed by their own attributes.
  return (
    <div
      ref={area}
      className="oks-pic-focus"
      onPointerDown={(event) => {
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        setLive(pointAt(event));
      }}
      onPointerMove={(event) => {
        if (live) setLive(pointAt(event));
      }}
      onPointerUp={(event) => {
        if (!live) return;
        const next = pointAt(event);
        setLive(null);
        onChange(next);
      }}
    >
      <svg className="oks-pic-focus-svg" aria-hidden="false">
        <image href={src} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
        <circle
          className="oks-pic-dot"
          cx={`${at.x}%`}
          cy={`${at.y}%`}
          r="8"
          role="slider"
          tabIndex={0}
          aria-label="Focus point"
          aria-valuetext={`${at.x}% from the left, ${at.y}% from the top`}
          aria-valuenow={at.x}
          aria-valuemin={0}
          aria-valuemax={100}
          onKeyDown={keys}
        />
      </svg>
    </div>
  );
}

/** The crop window: a frame over the picture to move and resize, with ready shapes. Saves a copy in Media. */
function CropWindow({
  src,
  file,
  startShape,
  onClose,
  onCrop,
}: {
  src: string;
  file: PictureFile;
  startShape: string;
  onClose: () => void;
  onCrop: (box: CropBox) => Promise<void>;
}) {
  const ratioOfPicture = file.width && file.height ? file.width / file.height : 1;
  /** The largest centred box of a shape ("free" keeps the whole picture). */
  const boxFor = (shape: string): CropBox => {
    const r = SHAPE_RATIO[shape];
    if (!r) return { x: 0, y: 0, width: 1, height: 1 };
    const height = Math.min(1, ratioOfPicture / r);
    const width = Math.min(1, (r * height) / ratioOfPicture);
    return { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
  };
  const [shape, setShape] = useState(startShape || "free");
  const [box, setBox] = useState<CropBox>(() => boxFor(startShape || "free"));
  const [saving, setSaving] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "move" | "size"; x: number; y: number; start: CropBox } | null>(null);
  const begin = (mode: "move" | "size", event: ReactPointerEvent) => {
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag.current = { mode, x: event.clientX, y: event.clientY, start: box };
  };
  const follow = (event: ReactPointerEvent) => {
    const d = drag.current;
    const r = area.current?.getBoundingClientRect();
    if (!d || !r) return;
    const dx = (event.clientX - d.x) / r.width;
    const dy = (event.clientY - d.y) / r.height;
    const s = d.start;
    if (d.mode === "move") {
      setBox({
        ...s,
        x: Math.min(1 - s.width, Math.max(0, s.x + dx)),
        y: Math.min(1 - s.height, Math.max(0, s.y + dy)),
      });
      return;
    }
    let width = Math.min(1 - s.x, Math.max(0.05, s.width + dx));
    let height = Math.min(1 - s.y, Math.max(0.05, s.height + dy));
    const ratio = SHAPE_RATIO[shape];
    if (ratio) {
      // Keep the shape: the height follows the width, and both shrink if the height runs out.
      height = (width * ratioOfPicture) / ratio;
      if (s.y + height > 1) {
        height = 1 - s.y;
        width = (height * ratio) / ratioOfPicture;
      }
    }
    setBox({ ...s, width, height });
  };
  const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Crop the picture"
      zIndex={1000}
      classNames={{ base: "oks-crop", body: "oks-crop-body" }}
      actions={
        <>
          <Button variant="bordered" onPress={onClose}>
            Cancel
          </Button>
          <Button
            color="primary"
            isLoading={saving}
            onPress={() => {
              setSaving(true);
              void onCrop(box).finally(() => setSaving(false));
            }}
          >
            Save a cropped copy
          </Button>
        </>
      }
    >
      <SegmentedControl
        aria-label="Shape of the crop"
        size="sm"
        options={[
          { value: "free", label: "Free" },
          ...PICTURE_SHAPES.map((s) => ({ value: s, label: SHAPE_LABELS[s]! })),
        ]}
        value={shape}
        onChange={(value) => {
          setShape(value);
          setBox(boxFor(value));
        }}
      />
      <div className="oks-crop-stage">
        <div
          ref={area}
          className="oks-crop-area"
          onPointerMove={follow}
          onPointerUp={() => (drag.current = null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a file of the site's Media, shown as it is */}
          <img src={src} alt="" draggable={false} />
          {/* The frame is SVG: the dark outside, the white frame and its corner are placed by their attributes. */}
          <svg className="oks-crop-svg" aria-hidden="true">
            <defs>
              <mask id="oks-crop-hole">
                <rect width="100%" height="100%" fill="#fff" />
                <rect
                  x={pct(box.x)}
                  y={pct(box.y)}
                  width={pct(box.width)}
                  height={pct(box.height)}
                  fill="#000"
                />
              </mask>
            </defs>
            <rect
              width="100%"
              height="100%"
              className="oks-crop-shade"
              mask="url(#oks-crop-hole)"
            />
            <rect
              x={pct(box.x)}
              y={pct(box.y)}
              width={pct(box.width)}
              height={pct(box.height)}
              className="oks-crop-box"
              onPointerDown={(event) => begin("move", event)}
            />
            <svg x={pct(box.x + box.width)} y={pct(box.y + box.height)} overflow="visible">
              <rect
                x="-8"
                y="-8"
                width="16"
                height="16"
                rx="4"
                className="oks-crop-handle"
                onPointerDown={(event) => begin("size", event)}
              />
            </svg>
          </svg>
        </div>
      </div>
      <p className="oks-crop-note">
        Drag the frame to move it and its corner to resize it. A new copy is saved in Media; the
        original stays as it is.
      </p>
    </Modal>
  );
}
