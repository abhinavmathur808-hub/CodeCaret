import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { carDownload, fetchModel } from "./modelBytes";

/* A small but valid GLB header ("glTF", version, own length) and a body. */
function glb(length = 4000) {
  const bytes = new Uint8Array(length).map((_, i) => i % 251);
  const head = new DataView(bytes.buffer);
  head.setUint32(0, 0x46546c67, true);
  head.setUint32(4, 2, true);
  head.setUint32(8, length, true);
  return bytes;
}

/* A response that delivers `body`, then drops the connection if asked. */
function respond(body, { status = 200, etag = '"v1"', drop = false } = {}) {
  let sent = false;
  const stream = new ReadableStream({
    pull(controller) {
      if (!sent) {
        sent = true;
        controller.enqueue(body.slice());
      } else if (drop) controller.error(new TypeError("Failed to fetch"));
      else controller.close();
    },
  });
  return new Response(stream, { status, headers: { etag } });
}

const rangeOf = (call) => call[1].headers.Range;
const load = async () => {
  const result = fetchModel("/car.glb").then(
    (buffer) => new Uint8Array(buffer),
    (error) => error
  );
  await vi.runAllTimersAsync(); // skip the pauses between tries
  return result;
};

describe("fetchModel", () => {
  const file = glb();
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("carries on from the byte where the connection dropped", async () => {
    const fetch = vi
      .fn()
      // The compressed first response marks the ETag weak; ranges do not.
      .mockResolvedValueOnce(respond(file.slice(0, 1500), { etag: 'W/"v1"', drop: true }))
      .mockResolvedValueOnce(respond(file.slice(1500, 2600), { status: 206, drop: true }))
      .mockResolvedValueOnce(respond(file.slice(2600), { status: 206 }));
    vi.stubGlobal("fetch", fetch);

    expect(await load()).toEqual(file);
    expect(fetch.mock.calls.map(rangeOf)).toEqual([undefined, "bytes=1500-", "bytes=2600-"]);
    expect(carDownload.progress).toBe(1);
  });

  it("uses the whole file when the server ignores the range", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(respond(file.slice(0, 1500), { drop: true }))
      .mockResolvedValueOnce(respond(file));
    vi.stubGlobal("fetch", fetch);

    expect(await load()).toEqual(file);
  });

  it("never splices two versions of the file together", async () => {
    const next = glb(3000);
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(respond(file.slice(0, 1500), { drop: true }))
      .mockResolvedValueOnce(respond(next.slice(1500), { status: 206, etag: '"v2"' }))
      .mockResolvedValueOnce(respond(next, { etag: '"v2"' }));
    vi.stubGlobal("fetch", fetch);

    expect(await load()).toEqual(next);
    expect(rangeOf(fetch.mock.calls[2])).toBeUndefined();
  });

  it("does not retry what cannot succeed", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("nope", { status: 404 }));
    vi.stubGlobal("fetch", fetch);

    expect((await load()).message).toBe("HTTP 404");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives up when try after try brings nothing", async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetch);

    expect((await load()).message).toBe("Failed to fetch");
    expect(fetch).toHaveBeenCalledTimes(8);
  });
});
