import { describe, it, expect } from "vitest";
import { attachGalleryUrls, urlsFromMediaRows, LISTING_GALLERY_CAP } from "@/lib/listingGallery";

describe("urlsFromMediaRows", () => {
  it("orders by sort_order, dedupes, caps, and drops non-http", () => {
    expect(
      urlsFromMediaRows([
        { id: "b", url: "https://b.example/b.jpg", sort_order: 2 },
        { id: "a", url: "https://a.example/a.jpg", sort_order: 1 },
        { id: "x", url: "javascript:alert(1)", sort_order: 0 },
        { id: "a2", url: "https://a.example/a.jpg", sort_order: 3 },
      ]),
    ).toEqual(["https://a.example/a.jpg", "https://b.example/b.jpg"]);
  });

  it("caps at LISTING_GALLERY_CAP", () => {
    const rows = Array.from({ length: LISTING_GALLERY_CAP + 3 }, (_, i) => ({
      id: String(i),
      url: `https://example.com/${i}.jpg`,
      sort_order: i,
    }));
    expect(urlsFromMediaRows(rows)).toHaveLength(LISTING_GALLERY_CAP);
  });
});

describe("attachGalleryUrls", () => {
  it("attaches ordered gallery_urls per event id", async () => {
    const client = {
      from: () => ({
        select: () => ({
          in: () => ({
            order: async () => ({
              data: [
                { event_id: "11111111-1111-4111-8111-111111111111", url: "https://e.com/2.jpg", sort_order: 1, id: "p2" },
                { event_id: "11111111-1111-4111-8111-111111111111", url: "https://e.com/1.jpg", sort_order: 0, id: "p1" },
                { event_id: "22222222-2222-4222-8222-222222222222", url: "https://e.com/z.jpg", sort_order: 0, id: "pz" },
              ],
              error: null,
            }),
          }),
        }),
      }),
    };
    const out = await attachGalleryUrls(
      client,
      [
        { id: "11111111-1111-4111-8111-111111111111", title: "A" },
        { id: "22222222-2222-4222-8222-222222222222", title: "B" },
        { id: "33333333-3333-4333-8333-333333333333", title: "C" },
      ],
      "event",
    );
    expect(out[0].gallery_urls).toEqual(["https://e.com/1.jpg", "https://e.com/2.jpg"]);
    expect(out[1].gallery_urls).toEqual(["https://e.com/z.jpg"]);
    expect(out[2].gallery_urls).toEqual([]);
  });

  it("returns empty galleries when the media read fails", async () => {
    const client = {
      from: () => ({
        select: () => ({
          in: () => ({
            order: async () => ({ data: null, error: { message: "nope" } }),
          }),
        }),
      }),
    };
    const out = await attachGalleryUrls(client, [{ id: "11111111-1111-4111-8111-111111111111" }], "place");
    expect(out[0].gallery_urls).toEqual([]);
  });
});
