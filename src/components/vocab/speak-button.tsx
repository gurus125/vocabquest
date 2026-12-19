"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icons";
import { speak, ttsSupported } from "@/lib/client/tts";

export function SpeakButton({ text, lang = "en", label }: { text: string; lang?: string; label?: string }) {
  const [ok, setOk] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- speech support is only known in the browser
  useEffect(() => setOk(ttsSupported()), []);
  if (!ok) return null;
  return (
    <button type="button" onClick={() => void speak(text, lang)} className="grid size-11 place-items-center rounded-full text-primary hover:bg-primary-soft" aria-label={label ?? `Hear “${text}”`}>
      <Icon name="volume" />
    </button>
  );
}
