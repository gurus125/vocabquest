"use client";

/**
 * Device text-to-speech (Web Speech API). Pronunciation and listen-and-spell
 * use the device's own voices – no audio is generated or uploaded.
 */
export function ttsSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function voices(): Promise<SpeechSynthesisVoice[]> {
  if (!ttsSupported()) return Promise.resolve([]);
  const v = speechSynthesis.getVoices();
  if (v.length) return Promise.resolve(v);
  return new Promise((resolve) => {
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1200);
  });
}

/** Language codes (e.g. "en", "fr") the device can speak. */
export async function availableTtsLanguages(): Promise<string[]> {
  const v = await voices();
  return [...new Set(v.map((x) => x.lang.split(/[-_]/)[0].toLowerCase()))];
}

export async function speak(text: string, lang = "en", rate = 0.9) {
  if (!ttsSupported()) return false;
  const v = await voices();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = rate;
  const voice = v.find((x) => x.lang.toLowerCase().startsWith(lang.toLowerCase()));
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
  return true;
}
