// Options for the stream overlay page, read from the address so a streamer can set them in OBS without a login:
//   /overlay/<fixtureId>?pos=top-left|top-center|bottom-left|bottom-center&scale=1.5&banner=0

export type OverlayPos = "top-left" | "top-center" | "bottom-left" | "bottom-center";
export type OverlayOptions = { pos: OverlayPos; scale: number; banner: boolean };

const POSITIONS: OverlayPos[] = ["top-left", "top-center", "bottom-left", "bottom-center"];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseOverlayOptions(sp: Record<string, string | string[] | undefined>): OverlayOptions {
  const pos = POSITIONS.find((p) => p === one(sp.pos)) ?? "top-left";
  const raw = Number(one(sp.scale));
  const scale = Number.isFinite(raw) && raw > 0 ? Math.min(3, Math.max(0.5, raw)) : 1;
  const b = one(sp.banner);
  return { pos, scale, banner: !(b === "0" || b === "false" || b === "off") };
}

/** The events worth flashing over the video: goals and cards. */
export const BANNER_KINDS = ["goal", "penalty_stroke_goal", "shootout_goal", "green_card", "yellow_card", "red_card"];
