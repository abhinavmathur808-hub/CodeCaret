/* ══════════════════════════════════════════════════════════════
   modelBytes — downloading the car so a bad connection can't lose it.

   The car model is the one big file the 3D scenes need (0.5 MB). On
   a slow or flaky connection a download can drop partway through,
   and a plain fetch then throws away everything it had: the car was
   gone for the rest of the visit. Here a dropped or stalled download
   carries on from the last byte received (an HTTP Range request).

   No three.js in this file: it only moves bytes.
   ══════════════════════════════════════════════════════════════ */

const STALL_MS = 30000; // silence this long counts as a dropped connection
const MAX_EMPTY_TRIES = 8; // give up after this many tries in a row with nothing new

/** Read by the home page's HUD while the car is on its way. */
export const carDownload = { state: "idle", progress: 0 }; // idle | loading | ready | failed

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const untilOnline = () =>
  globalThis.navigator?.onLine === false
    ? new Promise((resolve) => window.addEventListener("online", resolve, { once: true }))
    : Promise.resolve();

/** An error that trying again cannot fix. */
const fatal = (message) => Object.assign(new Error(message), { fatal: true });

/* A GLB states its own length in its header, which holds whether or
   not the server compressed the transfer. */
async function glbLength(parts) {
  const head = new DataView(await new Blob(parts).slice(0, 12).arrayBuffer());
  if (head.getUint32(0, true) !== 0x46546c67) throw fatal("Not a GLB model"); // "glTF"
  return head.getUint32(8, true);
}

/** The whole GLB at `url`, as an ArrayBuffer. */
export async function fetchModel(url) {
  carDownload.state = "loading";
  carDownload.progress = 0;

  let parts = [];
  let got = 0;
  let total = 0; // known once the first 12 bytes are in
  let tag = ""; // the file's ETag, so a resume never splices two versions
  let emptyTries = 0;

  const startOver = () => {
    parts = [];
    got = 0;
    total = 0;
  };

  for (;;) {
    const before = got;
    const abort = new AbortController();
    let stall = setTimeout(() => abort.abort(), STALL_MS);
    try {
      const res = await fetch(url, {
        signal: abort.signal,
        headers: got ? { Range: `bytes=${got}-` } : {},
      });
      if (res.status === 404 || res.status === 410) throw fatal(`HTTP ${res.status}`);
      if (!res.ok) {
        if (res.status === 416) startOver();
        throw new Error(`HTTP ${res.status}`);
      }

      /* Compressed responses carry the same ETag marked weak (W/). */
      const resTag = (res.headers.get("etag") || "").replace(/^W\//, "");
      if (got && res.status !== 206) startOver(); // the server sent the whole file again
      else if (got && resTag !== tag) {
        startOver(); // redeployed in between: these bytes belong to another file
        throw new Error("The model changed mid-download");
      }
      tag = resTag;

      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        clearTimeout(stall);
        stall = setTimeout(() => abort.abort(), STALL_MS);
        parts.push(value);
        got += value.byteLength;
        if (!total && got >= 12) total = await glbLength(parts);
        if (total) carDownload.progress = Math.min(1, got / total);
      }
      if (total && got >= total) return new Blob(parts).arrayBuffer();
      throw new Error("The download ended early");
    } catch (error) {
      if (error.fatal) throw error;
      emptyTries = got > before ? 0 : emptyTries + 1;
      if (emptyTries >= MAX_EMPTY_TRIES) throw error;
      await untilOnline();
      await sleep(Math.min(500 * 2 ** emptyTries, 8000));
    } finally {
      clearTimeout(stall);
    }
  }
}
