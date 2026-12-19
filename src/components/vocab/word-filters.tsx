"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Input, Select } from "@/components/ui/form";

/** Search and filters kept in the URL so lists are shareable and back-button friendly. */
export function WordFilters({ lists }: { lists?: { id: string; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(sp.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  useEffect(() => {
    const t = setTimeout(() => {
      if ((sp.get("q") ?? "") !== q) update("q", q.trim());
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto] lg:grid-cols-[1fr_auto_auto_auto]" role="search">
      <label className="sr-only" htmlFor="word-search">Search words</label>
      <Input id="word-search" type="search" placeholder="Search words…" value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="sr-only" htmlFor="word-status">Filter</label>
      <Select id="word-status" value={sp.get("status") ?? ""} onChange={(e) => update("status", e.target.value)}>
        <option value="">All words</option>
        <option value="new">New</option>
        <option value="learning">Learning</option>
        <option value="review">Review</option>
        <option value="mastered">Mastered</option>
        <option value="favourites">Favourites</option>
        <option value="pending">Being prepared</option>
        <option value="needs_attention">Needs attention</option>
      </Select>
      <label className="sr-only" htmlFor="word-sort">Sort</label>
      <Select id="word-sort" value={sp.get("sort") ?? "recent"} onChange={(e) => update("sort", e.target.value)}>
        <option value="recent">Recently added</option>
        <option value="alpha">A–Z</option>
        <option value="due">Next review</option>
        <option value="weak">Weakest first</option>
      </Select>
      {lists ? (
        <>
          <label className="sr-only" htmlFor="word-list">Collection</label>
          <Select id="word-list" value={sp.get("list") ?? ""} onChange={(e) => update("list", e.target.value)}>
            <option value="">All collections</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
        </>
      ) : null}
    </div>
  );
}
