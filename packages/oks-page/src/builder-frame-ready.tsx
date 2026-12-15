"use client";
// Says to the page builder that its canvas page is ready (React has taken over the page), so the builder writes the
// content into it only then and React never redraws over it.
import { useEffect } from "react";

export function BuilderFrameReady() {
  useEffect(() => {
    (window as unknown as { oksBuilderReady?: boolean }).oksBuilderReady = true;
    window.dispatchEvent(new Event("oks-builder-ready"));
  }, []);
  return null;
}
