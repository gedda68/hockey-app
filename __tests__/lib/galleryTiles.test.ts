import { describe, expect, it } from "vitest";
import { sanitizeTiles, videoEmbedUrl, visibleTiles } from "@/lib/gallery/tiles";

describe("videoEmbedUrl", () => {
  it("accepts YouTube and Vimeo links", () => {
    expect(videoEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbedUrl("https://youtu.be/dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbedUrl("https://vimeo.com/123456789")).toBe("https://player.vimeo.com/video/123456789");
  });
  it("rejects anything else", () => {
    expect(videoEmbedUrl("http://youtu.be/dQw4w9WgXcQ")).toBeNull();
    expect(videoEmbedUrl("https://evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(videoEmbedUrl("javascript:alert(1)")).toBeNull();
  });
});

describe("sanitizeTiles / visibleTiles", () => {
  it("drops nameless tiles, bad items and path tricks", () => {
    const t = sanitizeTiles([
      { title: " ", items: [] },
      { id: "a", title: "Club", items: [
        { type: "image", url: "/icons/home-gallery/platform/a.png" },
        { type: "image", url: "/icons/home-gallery/../secret.png" },
        { type: "image", url: "https://x.example/a.png" },
        { type: "video", url: "https://vimeo.com/123456789" },
        { type: "video", url: "https://example.com/v" },
      ] },
      { id: "b", title: "Empty", items: [] },
    ]);
    expect(t).toHaveLength(2);
    expect(t[0].items.map((i) => i.type)).toEqual(["image", "video"]);
    expect(visibleTiles(t).map((x) => x.title)).toEqual(["Club"]);
  });
});
