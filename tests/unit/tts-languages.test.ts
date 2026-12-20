import { describe, expect, it } from "vitest";
import { normalizeTtsLanguages, TtsLanguagesInput } from "@/lib/practice/tts-languages";

// One entry per voice, the way Edge on Windows reports its 70+ languages.
const EDGE_LIKE = "af am ar az bg bn bs ca cs cy da de el en es et eu fa fi fil fr ga gl gu he hi hr hu hy id is it ja jv ka kk km kn ko lo lt lv mk ml mn mr ms mt my nb ne nl pl ps pt ro ru si sk sl so sq sr su sv sw ta te th tr uk ur uz vi zh zu"
  .split(" ")
  .flatMap((l) => [`${l}-US`, `${l}_GB`, `${l}-Latn-XX`]);

describe("device text-to-speech languages", () => {
  it("accepts a device with voices in many languages", () => {
    const parsed = TtsLanguagesInput.parse(EDGE_LIKE);
    expect(parsed).toHaveLength(76);
    expect(parsed).toContain("en");
    expect(parsed).toContain("fil");
  });

  it("reduces voices to distinct lowercase base codes", () => {
    expect(normalizeTtsLanguages(["en-US", "EN-gb", "fr_FR", "fr", " de-DE"])).toEqual(["en", "fr", "de"]);
  });

  it("drops entries that are not language codes", () => {
    expect(normalizeTtsLanguages(["", "-", "english", "12", "en-US"])).toEqual(["en"]);
    expect(normalizeTtsLanguages(undefined)).toEqual([]);
    expect(TtsLanguagesInput.parse(undefined)).toEqual([]);
  });

  it("still rejects absurd input", () => {
    expect(() => TtsLanguagesInput.parse(Array.from({ length: 1001 }, () => "en"))).toThrow();
    expect(() => TtsLanguagesInput.parse(["x".repeat(41)])).toThrow();
  });
});
