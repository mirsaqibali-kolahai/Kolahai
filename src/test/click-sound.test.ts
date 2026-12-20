import { afterEach, describe, expect, it, vi } from "vitest";

const built: Array<{ started: string[] }> = [];

class FakeAudioContext {
  state = "running";
  sampleRate = 48000;
  currentTime = 0;
  destination = { connect: (target: unknown) => target };
  started: string[] = [];
  resume = vi.fn(async () => {});

  constructor() {
    built.push(this);
  }

  createBuffer(_channels: number, frames: number) {
    return { getChannelData: () => new Float32Array(frames) };
  }

  createBufferSource() {
    const self = this;
    return {
      buffer: null,
      connect: (target: unknown) => target,
      start: () => self.started.push("noise"),
      stop: () => {},
    };
  }

  createBiquadFilter() {
    return { type: "", frequency: { value: 0 }, Q: { value: 0 }, connect: (target: unknown) => target };
  }

  createGain() {
    return {
      gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
      connect: (target: unknown) => target,
    };
  }

  createOscillator() {
    const self = this;
    return {
      type: "",
      frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
      connect: (target: unknown) => target,
      start: () => self.started.push("tone"),
      stop: () => {},
    };
  }
}

async function loadModule() {
  vi.resetModules();
  return import("@/lib/click-sound");
}

afterEach(() => {
  built.length = 0;
  vi.unstubAllGlobals();
});

describe("click sound", () => {
  it("does not open an audio context just by importing the module", async () => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    await loadModule();
    expect(built).toHaveLength(0);
  });

  it("plays a short click when the button is pressed", async () => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const { playClickSound } = await loadModule();
    playClickSound();
    expect(built).toHaveLength(1);
    expect(built[0]?.started).toEqual(["noise", "tone"]);
  });

  it("stays silent when the browser has no audio support", async () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    const { playClickSound } = await loadModule();
    expect(() => playClickSound()).not.toThrow();
    expect(built).toHaveLength(0);
  });
});
