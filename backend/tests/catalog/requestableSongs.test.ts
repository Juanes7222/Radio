import { describe, expect, it, vi } from "vitest";
import { getAllRequestableSongs, searchRequestableSongs, type SongRequest } from "../../src/modules/azuracast/proxy.service";
import { normalizeSearch } from "../../src/shared/utils/sanitize";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock("axios", () => ({ default: request }));
vi.mock("../../src/config", () => ({
  config: { azuracast: { url: "https://station.example", stationId: "radio", apiKey: "" } },
}));
vi.mock("../../src/shared/logger/logger", () => ({ logger: { info: vi.fn() } }));

function song(request_id: string, artist: string, title: string): SongRequest {
  return { request_id, song: { artist, title } };
}

describe("requestable songs", () => {
  it("requires all search words and ignores accents, case and word order", () => {
    const match = song("1", "Jesús Adrián Romero", "Tu fidelidad");
    const other = song("2", "Abel Zavala", "Tu fidelidad");

    expect(searchRequestableSongs([match, other], normalizeSearch("  FIDEL   jesus "), 1, 25)).toEqual([match]);
  });

  it("spreads each artist across pages without changing the default catalog order", async () => {
    const firstArtist = song("1", "Abel Zavala", "Te pertenezco");
    const sameArtist = song("2", "Abel Zavala", "Nada es imposible");
    const anotherArtist = song("3", "Jesús Adrián Romero", "Tu fidelidad");
    const source = [firstArtist, sameArtist, anotherArtist];
    request.mockResolvedValueOnce({ data: source, status: 200 });
    const apiRequest = { method: "GET", headers: {}, query: { search: "different", sort: "discovery" } };

    const [standard, discovery] = await Promise.all([
      getAllRequestableSongs(apiRequest),
      getAllRequestableSongs(apiRequest, true),
    ]);

    expect(standard).toEqual(source);
    expect(searchRequestableSongs(discovery, "", 1, 2)).toEqual([firstArtist, anotherArtist]);
    expect(searchRequestableSongs(discovery, "", 2, 2)).toEqual([sameArtist]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[0].params).not.toHaveProperty("search");
  });
});
