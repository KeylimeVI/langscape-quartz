import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import type { Root as HastRoot, Element as HastElement } from "hast";
import { isAudioOnlyWebmBytes, isAudioOnlyWebmFile } from "../src/index";
import { upgradeAudioOnlyWebmVideos } from "../src/audio/webm";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "langscape-webm-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

/** Encode a minimal EBML element with 1-byte VINT size (< 127 bytes). */
function ebmlEl(idBytes: number[], payload: number[]): number[] {
  if (payload.length >= 127) throw new Error("Helper only supports payloads < 127 bytes");
  return [...idBytes, 0x80 | payload.length, ...payload];
}

function makeSyntheticWebm(trackTypes: number[]): Uint8Array {
  const ebmlHeader = ebmlEl([0x1a, 0x45, 0xdf, 0xa3], [0x42, 0x86, 0x81, 0x01]);
  const trackEntries = trackTypes.flatMap((trackType) =>
    ebmlEl([0xae], ebmlEl([0x83], [trackType])),
  );
  const tracks = ebmlEl([0x16, 0x54, 0xae, 0x6b], trackEntries);
  const segment = ebmlEl([0x18, 0x53, 0x80, 0x67], tracks);
  return new Uint8Array([...ebmlHeader, ...segment]);
}

describe("WebM EBML audio-only detector", () => {
  it("detects audio-only WebM containers and rejects video or invalid containers", () => {
    expect(isAudioOnlyWebmBytes(makeSyntheticWebm([2]))).toBe(true);
    expect(isAudioOnlyWebmBytes(makeSyntheticWebm([2, 2]))).toBe(true);
    expect(isAudioOnlyWebmBytes(makeSyntheticWebm([1]))).toBe(false);
    expect(isAudioOnlyWebmBytes(makeSyntheticWebm([1, 2]))).toBe(false);
    expect(isAudioOnlyWebmBytes(new Uint8Array([0x00, 0x01, 0x02, 0x03]))).toBe(false);
    expect(isAudioOnlyWebmBytes(new Uint8Array([]))).toBe(false);
  });

  it("upgrades audio-only <video> embeds to <audio> while leaving video .webm intact", () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "Audio"), { recursive: true });
    const audioPath = path.join(dir, "Audio/Recording 2026-12-18.webm");
    const videoPath = path.join(dir, "Audio/Demo Video.webm");
    fs.writeFileSync(audioPath, makeSyntheticWebm([2]));
    fs.writeFileSync(videoPath, makeSyntheticWebm([1, 2]));

    expect(isAudioOnlyWebmFile(audioPath)).toBe(true);
    expect(isAudioOnlyWebmFile(videoPath)).toBe(false);

    const root: HastRoot = {
      type: "root",
      children: [
        {
          type: "element",
          tagName: "video",
          properties: { src: "../Audio/Recording-2026-12-18.webm", controls: true },
          children: [],
        },
        {
          type: "element",
          tagName: "video",
          properties: { src: "../Audio/Demo-Video.webm", controls: true },
          children: [],
        },
      ],
    };

    upgradeAudioOnlyWebmVideos(
      root,
      dir,
      ["Audio/Recording 2026-12-18.webm", "Audio/Demo Video.webm"],
      "Notes/phonology",
    );

    const first = root.children[0] as HastElement;
    const second = root.children[1] as HastElement;
    expect(first.tagName).toBe("audio");
    expect(first.properties?.className).toContain("langscape-audio");
    expect(second.tagName).toBe("video");
  });
});
