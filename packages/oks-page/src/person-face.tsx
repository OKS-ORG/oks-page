"use client";
// A team member's face (step 348, gap 18): their photo (Your account › Profile) where they have one, else their letters.
// The photos come once with the admin frame (person-photo.ts teamPhotos), so a list does not have to fetch them.
import { Avatar, type AvatarProps } from "oks-ui";
import type { ReactNode } from "react";
import { useMenuHints } from "./admin-appearance-context";

/** The photo of a team member by their id, or by their name when the list only knows the name. */
export function usePersonPhoto(id?: string | null, name?: string | null): string | undefined {
  const { photos } = useMenuHints();
  return (
    (id ? photos[`id:${id}`] : undefined) ?? (name ? photos[`name:${name.trim()}`] : undefined)
  );
}

/** The oks-ui Avatar with the person's photo in it when they have one. */
export function PersonAvatar({ personId, ...props }: AvatarProps & { personId?: string | null }) {
  const src = usePersonPhoto(personId, typeof props.name === "string" ? props.name : null);
  return <Avatar {...props} {...(src ? { src } : {})} />;
}

/** A small round face of the admin's own design (dashboard rows): the photo, or the letters given. */
export function PersonDot({
  name,
  letters,
  className,
  size,
}: {
  name: string;
  letters: ReactNode;
  className: string;
  size?: string;
}) {
  const src = usePersonPhoto(null, name);
  return (
    <span
      className={className}
      data-size={size}
      data-photo={src ? "" : undefined}
      aria-hidden="true"
    >
      {src ? (
        // A 24 px photo from the site's own library: next/image would only add a resize round trip.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" />
      ) : (
        letters
      )}
    </span>
  );
}
