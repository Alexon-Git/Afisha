export type ImageLike = { complete: boolean; naturalWidth: number };

// An <img> whose load already failed before React attached onError (pre-hydration)
// reports complete=true with naturalWidth=0.
export function isBrokenImage(img: ImageLike | null | undefined): boolean {
  return Boolean(img && img.complete && img.naturalWidth === 0);
}

// Failure is tracked per source, so a new source is never treated as failed.
export function isFailed(failedSource: string | null, source: string | null): boolean {
  return source !== null && failedSource === source;
}
