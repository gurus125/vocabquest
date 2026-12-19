"use client";

import { useEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import type { Option, QuestionPrompt, QuestionType, SubmittedAnswer } from "@/lib/practice/types";
import { QUESTION_TYPE_LABEL } from "@/lib/practice/types";
import type { PublicQuestion, AnswerResult } from "@/lib/practice/session-types";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { speak } from "@/lib/client/tts";
import { textDirection } from "@/lib/text/normalize";

/** Renders a sentence with the blank as a visually distinct, screen-reader friendly gap. */
function Sentence({ text, lang }: { text: string; lang?: string }) {
  const parts = text.split("____");
  return (
    <p className="text-lg leading-relaxed" lang={lang} dir={lang ? textDirection(lang) : undefined}>
      {parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < parts.length - 1 ? (
            <span className="mx-1 inline-block min-w-16 border-b-2 border-primary align-baseline" aria-label="blank">
              <span className="sr-only">blank</span>
            </span>
          ) : null}
        </span>
      ))}
    </p>
  );
}

function PromptBlock({ type, prompt }: { type: QuestionType; prompt: QuestionPrompt }) {
  const lang = prompt.wordLang;
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold uppercase tracking-wide text-primary">{QUESTION_TYPE_LABEL[type]}</p>
      <h2 className="text-lg font-semibold" id="question-instruction">
        {prompt.instruction}
      </h2>
      {prompt.word && type !== "listen_spell" ? (
        <p className="text-3xl font-bold tracking-tight" lang={lang} dir={lang ? textDirection(lang) : undefined}>
          {prompt.word}
          {prompt.partOfSpeech ? <span className="ml-2 align-middle text-sm font-normal text-muted">({prompt.partOfSpeech})</span> : null}
        </p>
      ) : null}
      {prompt.definition ? (
        <p className="rounded-xl bg-surface-2 p-3 text-lg">
          {prompt.partOfSpeech && !prompt.word ? <span className="mr-2 text-sm text-muted">({prompt.partOfSpeech})</span> : null}
          {prompt.definition}
        </p>
      ) : null}
      {prompt.sentence ? <Sentence text={prompt.sentence} lang={lang} /> : null}
      {prompt.hint ? <p className="text-sm text-muted">Hint: {prompt.hint}</p> : null}
    </div>
  );
}

export function OptionsAnswer({
  options,
  disabled,
  selected,
  correctId,
  onPick,
  lang,
}: {
  options: Option[];
  disabled: boolean;
  selected: string | null;
  correctId?: string | null;
  onPick: (id: string) => void;
  lang?: string;
}) {
  useEffect(() => {
    if (disabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const n = Number(e.key);
      if (n >= 1 && n <= options.length) onPick(options[n - 1].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [disabled, options, onPick]);
  return (
    <div role="radiogroup" aria-labelledby="question-instruction" className="grid gap-2">
      {options.map((o, i) => {
        const isSel = selected === o.id;
        const isCorrect = correctId === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={isSel}
            disabled={disabled}
            onClick={() => onPick(o.id)}
            className={clsx(
              "flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-[16px] transition-colors",
              !disabled && "hover:border-primary",
              isCorrect && "border-success bg-success-soft",
              isSel && correctId && !isCorrect && "border-danger bg-danger-soft",
              isSel && !correctId && "border-primary bg-primary-soft",
              !isSel && !isCorrect && "border-border bg-surface",
            )}
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-sm font-semibold text-muted" aria-hidden="true">
              {i + 1}
            </span>
            <span className="flex-1" lang={o.lang ?? lang}>
              {o.text}
            </span>
            {isCorrect ? <Icon name="check" className="size-5 text-success" aria-label="Correct answer" /> : null}
            {isSel && correctId && !isCorrect ? <Icon name="x" className="size-5 text-danger" aria-label="Your answer" /> : null}
          </button>
        );
      })}
    </div>
  );
}

function TypedAnswer({ disabled, onSubmit, lang, speakText }: { disabled: boolean; onSubmit: (text: string) => void; lang?: string; speakText?: string }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    if (speakText) void speak(speakText, lang ?? "en");
  }, [speakText, lang]);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled) onSubmit(text);
      }}
      className="space-y-3"
    >
      {speakText ? (
        <Button type="button" variant="secondary" onClick={() => void speak(speakText, lang ?? "en")}>
          <Icon name="volume" /> Play again
        </Button>
      ) : null}
      <label htmlFor="typed-answer" className="sr-only">
        Your answer
      </label>
      <input
        id="typed-answer"
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={disabled}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        lang={lang}
        dir={lang ? textDirection(lang) : undefined}
        className="w-full min-h-14 rounded-xl border-2 border-border bg-surface px-4 text-lg focus-visible:border-primary focus-visible:outline-none"
        placeholder="Type your answer"
      />
      <div className="flex gap-2">
        <Button type="submit" size="lg" disabled={disabled || !text.trim()}>
          Check
        </Button>
        <Button type="button" variant="ghost" size="lg" disabled={disabled} onClick={() => onSubmit("")}>
          I don&apos;t know
        </Button>
      </div>
    </form>
  );
}

/** Matching without drag and drop: pick a word, then its meaning (WCAG 2.5.7). */
function MatchingAnswer({ left, options, disabled, onSubmit, result }: { left: Option[]; options: Option[]; disabled: boolean; onSubmit: (pairs: Record<string, string>) => void; result?: AnswerResult | null }) {
  const [active, setActive] = useState<string | null>(left[0]?.id ?? null);
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const used = new Set(Object.values(pairs));
  const assign = (rightId: string) => {
    if (!active || disabled) return;
    setPairs((p) => {
      const next = { ...p };
      for (const k of Object.keys(next)) if (next[k] === rightId) delete next[k];
      next[active] = rightId;
      return next;
    });
    const nextLeft = left.find((l) => l.id !== active && !pairs[l.id]);
    setActive(nextLeft?.id ?? null);
  };
  const complete = left.every((l) => pairs[l.id]);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Choose a word, then choose its meaning. You can change a pair at any time.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <ul className="space-y-2" aria-label="Words">
          {left.map((l) => {
            const ok = result?.perItem?.[l.id];
            const rightText = options.find((o) => o.id === pairs[l.id])?.text;
            return (
              <li key={l.id}>
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={active === l.id}
                  onClick={() => setActive(l.id)}
                  className={clsx(
                    "w-full min-h-14 rounded-xl border-2 px-4 py-2 text-left",
                    active === l.id && !disabled ? "border-primary bg-primary-soft" : "border-border bg-surface",
                    ok === true && "border-success bg-success-soft",
                    ok === false && "border-danger bg-danger-soft",
                  )}
                >
                  <span className="font-semibold" lang={l.lang}>{l.text}</span>
                  <span className="block text-sm text-muted">{rightText ? `→ ${rightText}` : "Not matched yet"}</span>
                  {result && ok === false && typeof result.correctAnswer === "object" ? (
                    <span className="block text-sm text-success">Correct: {(result.correctAnswer as Record<string, string>)[l.id]}</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
        <ul className="space-y-2" aria-label="Meanings">
          {options.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                disabled={disabled || !active}
                onClick={() => assign(o.id)}
                className={clsx("w-full min-h-14 rounded-xl border-2 px-4 py-2 text-left", used.has(o.id) ? "border-border bg-surface-2 text-muted" : "border-border bg-surface hover:border-primary")}
              >
                {o.text}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {!result ? (
        <Button size="lg" disabled={disabled || !complete} onClick={() => onSubmit(pairs)}>
          Check matches
        </Button>
      ) : null}
    </div>
  );
}

export function QuestionView({
  question,
  disabled,
  result,
  onAnswer,
}: {
  question: PublicQuestion;
  disabled: boolean;
  result: AnswerResult | null;
  onAnswer: (a: SubmittedAnswer) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const correctOptionId = result && !result.feedbackHidden ? (result.correctOptionId ?? null) : null;
  const { prompt, type } = question;
  const typed = prompt.mode === "typed" || type === "type_word" || type === "listen_spell";
  return (
    <div className="space-y-5">
      <PromptBlock type={type} prompt={prompt} />
      {type === "matching" ? (
        <MatchingAnswer left={prompt.left ?? []} options={question.options} disabled={disabled} result={result} onSubmit={(pairs) => onAnswer({ kind: "matching", pairs })} />
      ) : typed ? (
        <TypedAnswer disabled={disabled} lang={prompt.wordLang} speakText={type === "listen_spell" ? prompt.speak : undefined} onSubmit={(text) => onAnswer({ kind: "typed", text })} />
      ) : (
        <OptionsAnswer
          options={question.options}
          disabled={disabled}
          selected={selected}
          correctId={correctOptionId}
          lang={type === "reverse_mcq" || type === "synonym_mcq" || type === "antonym_mcq" || type === "fill_blank" ? prompt.wordLang : undefined}
          onPick={(id) => {
            if (disabled) return;
            setSelected(id);
            onAnswer({ kind: "option", optionId: id });
          }}
        />
      )}
    </div>
  );
}
