import test from "node:test";
import assert from "node:assert/strict";
import { recordMap } from "../src/utils/recording.js";

function setup(t, supported = "vp9") {
  const ref = { current: null };
  const map = { current: {} };
  const track = new EventTarget();
  const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
  const log = { requests: [], messages: [], states: [], downloads: [], revoked: [] };
  track.stop = () => { track.readyState = "ended"; };
  class Recorder {
    static isTypeSupported(type) { return type.endsWith(supported); }
    constructor(source, options) {
      log.options = options;
      log.recorder = this;
      this.mimeType = options?.mimeType || "video/mp4";
      this.state = "inactive";
    }
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob(["last"], { type: this.mimeType }) });
        this.onstop?.();
      });
    }
  }
  const devices = { getDisplayMedia(options) { log.requests.push(options); return Promise.resolve(stream); } };
  const browser = { MediaRecorder: Recorder, setTimeout: fn => fn() };
  const globals = {
    window: browser, navigator: { mediaDevices: devices },
    document: { createElement: () => ({ click() { log.downloads.push(this.download); } }) }
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  t.mock.method(URL, "createObjectURL", blob => { log.blob = blob; return "blob:test"; });
  t.mock.method(URL, "revokeObjectURL", url => log.revoked.push(url));
  t.mock.method(console, "warn", () => {});
  t.mock.method(console, "error", () => {});
  const start = () => recordMap(ref, map, state => log.states.push(state), msg => log.messages.push(msg));
  return { start, ref, map, log, browser, devices, track };
}

test("request immediately, crop to map, prevent duplicates and save final chunk", async t => {
  const { start, ref, map, log, browser, track } = setup(t);
  browser.CropTarget = { fromElement: element => ({ element }) };
  track.cropTo = target => { log.cropped = target.element; };
  const pending = start();
  assert.equal(log.requests[0].audio, false);
  assert.equal(log.requests[0].video.frameRate.ideal, 30);
  assert.equal(log.requests[0].preferCurrentTab, true);
  await Promise.all([pending, start()]);
  assert.equal(log.cropped, map.current);
  assert.equal(log.messages.length, 0);
  assert.match(log.recorder.mimeType, /vp9/);
  assert.equal(log.options.videoBitsPerSecond, 12_000_000);
  log.recorder.ondataavailable({ data: new Blob(["first"]) });
  ref.current.stop();
  await start();
  assert.equal(log.requests.length, 1);
  assert.equal(await log.blob.text(), "firstlast");
  assert.deepEqual(log.downloads, ["railway-route-recording.webm"]);
  assert.deepEqual(log.revoked, ["blob:test"]);
  assert.deepEqual(log.states, [true, false]);
  assert.equal(track.readyState, "ended");
  assert.equal(ref.current, null);
});

for (const [width, height, rate] of [[1280, 720, 8], [2560, 1440, 21.333333], [3840, 2160, 40]]) {
  test(`recording bitrate scales for ${height}p`, async t => {
    const { track, start, log, ref } = setup(t);
    track.getSettings = () => ({ width, height });
    await start();
    assert.equal(log.options.videoBitsPerSecond, Math.round(rate * 1_000_000));
    ref.current.dispose();
  });
}

test("retry with browser bitrate when custom bitrate is rejected", async t => {
  const { browser, start, log, ref } = setup(t);
  browser.MediaRecorder = class extends browser.MediaRecorder {
    constructor(stream, options) {
      if (options.videoBitsPerSecond) throw Error("unsupported bitrate");
      super(stream, options);
    }
  };
  await start();
  assert.deepEqual(log.options, { mimeType: "video/webm;codecs=vp9" });
  ref.current.dispose();
});

for (const mode of ["no Region Capture", "no cropTo", "target failure", "crop failure"]) {
  test(mode + " records full surface until sharing ends", async t => {
    const { start, ref, log, browser, track } = setup(t, "vp8");
    if (mode !== "no Region Capture") browser.CropTarget = { fromElement() {
      if (mode === "target failure") throw Error("target");
      return {};
    } };
    if (mode !== "no cropTo") track.cropTo = async () => { throw Error("crop"); };
    await start();
    assert.match(log.messages[0], /entire shared/);
    assert.match(log.recorder.mimeType, /vp8/);
    track.dispatchEvent(new Event("ended"));
    await Promise.resolve();
    assert.equal(log.downloads.length, 1);
    assert.equal(ref.current, null);
  });
}

test("consecutive sessions use fresh tracks and browser default then plain WebM", async t => {
  const { start, ref, log, browser, devices, track } = setup(t, "none");
  await start();
  ref.current.stop();
  await Promise.resolve();
  const next = new EventTarget();
  next.stop = () => { next.stopped = true; };
  devices.getDisplayMedia = async () => ({ getTracks: () => [next], getVideoTracks: () => [next] });
  browser.MediaRecorder.isTypeSupported = type => type === "video/webm";
  await start();
  ref.current.stop();
  await Promise.resolve();
  assert.deepEqual(log.downloads, ["railway-route-recording.mp4", "railway-route-recording.webm"]);
  assert.equal(track.readyState, "ended");
  assert.ok(next.stopped);
  assert.equal(log.revoked.length, 2);
  assert.equal(await log.blob.text(), "last");
});

test("unsupported APIs, permission denial and cancellation release the session", async t => {
  const { start, devices, ref, log, browser } = setup(t);
  delete devices.getDisplayMedia;
  await start();
  for (const name of ["NotAllowedError", "AbortError"]) {
    devices.getDisplayMedia = async () => { throw new DOMException("picker", name); };
    await start();
    assert.equal(ref.current, null);
  }
  delete browser.MediaRecorder;
  await start();
  assert.match(log.messages[0], /unavailable/);
  assert.match(log.messages[1], /denied/);
  assert.match(log.messages[2], /cancelled/);
  assert.match(log.messages[3], /unavailable/);
});

for (const mode of ["pending unmount", "active unmount", "start failure", "recorder error"]) {
  test(mode + " releases tracks without a download", async t => {
    const { start, ref, log, browser, track } = setup(t);
    if (mode === "start failure") browser.MediaRecorder.prototype.start = () => { throw Error("failed"); };
    const pending = start();
    if (mode === "pending unmount") ref.current.dispose();
    await pending;
    if (mode === "active unmount") ref.current.dispose();
    if (mode === "recorder error") log.recorder.onerror({ error: Error("failed") });
    await Promise.resolve();
    assert.equal(track.readyState, "ended");
    assert.equal(ref.current, null);
    assert.equal(log.downloads.length, 0);
  });
}
