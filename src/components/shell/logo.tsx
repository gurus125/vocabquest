export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 font-bold tracking-tight">
      <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-primary text-sm text-on-primary">
        Vq
      </span>
      {compact ? null : <span className="text-lg">VocabQuest</span>}
    </span>
  );
}
