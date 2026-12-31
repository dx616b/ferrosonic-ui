"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, ChevronDown, ChevronUp, ListPlus, Star, Trash2 } from "lucide-react";

import { CoverArt } from "@/components/cover-art";
import { formatTime } from "@/lib/ferrosonic/format";
import type { Track } from "@/lib/ferrosonic/types";
import { cn } from "@/lib/utils";

type SortKey = "number" | "title" | "artist" | "album" | "genre" | "duration";
type SortState = { key: SortKey; direction: "asc" | "desc" };

const COLUMNS: { key: SortKey; label: string; className: string }[] = [
  { key: "number", label: "#", className: "w-12" },
  { key: "title", label: "Title", className: "min-w-[220px] w-[30%]" },
  { key: "artist", label: "Artist", className: "min-w-[130px] w-[18%]" },
  { key: "album", label: "Album", className: "min-w-[130px] w-[18%]" },
  { key: "genre", label: "Genre", className: "min-w-[110px] w-[15%]" },
  { key: "duration", label: "Duration", className: "w-20" },
];

export function SongList({
  songs,
  empty,
  currentId,
  currentIndex,
  albumNumbers,
  onPlay,
  onAppend,
  onStar,
  onRemove,
}: {
  songs: Track[];
  empty: string;
  currentId?: string | null;
  currentIndex?: number | null;
  albumNumbers?: boolean;
  onPlay: (index: number) => void;
  onAppend?: (track: Track) => void;
  onStar?: (track: Track) => void;
  onRemove?: (index: number) => void;
}) {
  const [sort, setSort] = useState<SortState | null>(null);
  const currentRow = useRef<HTMLTableRowElement>(null);
  const rows = useMemo(() => {
    const indexed = songs.map((track, index) => ({ track, index }));
    if (!sort) return indexed;
    const compareText = (a: string | undefined, b: string | undefined) =>
      (a ?? "").localeCompare(b ?? "", undefined, { numeric: true, sensitivity: "base" });
    const visibleNumber = (row: (typeof indexed)[number]) =>
      albumNumbers && row.track.track != null ? row.track.track : row.index + 1;
    return indexed.toSorted((a, b) => {
      let order = 0;
      switch (sort.key) {
        case "number":
          order = visibleNumber(a) - visibleNumber(b);
          break;
        case "title":
          order = compareText(a.track.title, b.track.title);
          break;
        case "artist":
          order = compareText(a.track.artist, b.track.artist);
          break;
        case "album":
          order = compareText(a.track.album, b.track.album);
          break;
        case "genre":
          order = compareText(a.track.genre, b.track.genre);
          break;
        case "duration":
          order = (a.track.duration ?? -1) - (b.track.duration ?? -1);
          break;
      }
      if (order === 0) order = a.index - b.index;
      return sort.direction === "asc" ? order : -order;
    });
  }, [albumNumbers, songs, sort]);

  useEffect(() => {
    if (currentIndex == null) return;
    currentRow.current?.scrollIntoView({ block: "center", inline: "nearest" });
  }, [currentIndex, sort]);

  function toggleSort(key: SortKey) {
    setSort((current) =>
      current?.key === key
        ? { key, direction: current.direction === "asc" ? "desc" : "asc" }
        : { key, direction: "asc" },
    );
  }

  if (songs.length === 0) {
    return <p className="text-sm text-[var(--ferro-muted)]" role="status">{empty}</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-white/10">
      <table className="w-full min-w-[760px] border-collapse text-left">
        <thead className="sticky top-0 z-10 bg-[#07131c] text-[10px] uppercase tracking-[0.12em] text-[var(--ferro-muted)]">
          <tr>
            {COLUMNS.map(({ key, label, className }) => {
              const active = sort?.key === key;
              return (
                <th key={key} scope="col" aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"} className={cn("border-b border-white/10 px-2 py-2", className)}>
                  <button
                    type="button"
                    onClick={() => toggleSort(key)}
                    aria-label={`Sort by ${label}${active ? `, ${sort.direction === "asc" ? "ascending" : "descending"}` : ""}`}
                    className="inline-flex items-center gap-1.5 rounded px-1 py-1 text-left hover:text-[var(--ferro-cyan)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    {label}
                    {active ? (
                      sort.direction === "asc" ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />
                    ) : (
                      <ArrowUpDown className="size-3 opacity-60" aria-hidden />
                    )}
                  </button>
                </th>
              );
            })}
            {onAppend || onStar || onRemove ? <th scope="col" aria-label="Actions" className="w-24 border-b border-white/10 px-2 py-2" /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ track, index }) => {
            const current = currentIndex != null ? index === currentIndex : currentId != null && track.id === currentId;
            const number = albumNumbers && track.track != null ? track.track : index + 1;
            return (
              <tr
                key={`${track.id}-${index}`}
                ref={current ? currentRow : undefined}
                className={cn(
                  "group border-b border-white/5 last:border-0 hover:bg-white/5",
                  current && "bg-[var(--ferro-cyan)]/10 text-[var(--ferro-yellow)]",
                )}
              >
                <td className="px-2 py-2 align-middle font-mono text-xs tabular-nums text-[var(--ferro-muted)]">
                  {current ? "▶" : number}
                </td>
                <td className="max-w-[360px] px-2 py-2 align-middle">
                  <button type="button" onClick={() => onPlay(index)} className="flex w-full min-w-0 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
                    {track.coverArtId ? <CoverArt id={track.coverArtId} size={96} className="size-9 shrink-0 rounded" /> : null}
                    {track.starred ? <Star className="size-3.5 shrink-0 fill-current text-[var(--ferro-yellow)]" aria-label="Starred" /> : null}
                    <span className="min-w-0 whitespace-normal break-words text-sm" title={track.title}>{track.title}</span>
                  </button>
                </td>
                <td className="px-2 py-2 align-middle text-sm whitespace-normal break-words">{track.artist ?? "—"}</td>
                <td className="px-2 py-2 align-middle text-sm whitespace-normal break-words">{track.album ?? "—"}</td>
                <td className="px-2 py-2 align-middle text-sm whitespace-normal break-words text-[var(--ferro-muted)]">{track.genre ?? "—"}</td>
                <td className="px-2 py-2 align-middle text-right font-mono text-xs tabular-nums text-[var(--ferro-muted)]">
                  {track.duration ? formatTime(track.duration) : "—"}
                </td>
                {onAppend || onStar || onRemove ? (
                  <td className="px-2 py-2 align-middle">
                    <div className="flex items-center justify-end gap-1">
                      {onAppend ? (
                        <button type="button" aria-label={`Queue ${track.title}`} className="rounded p-2 hover:bg-white/10 [@media(hover:hover)]:p-1 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100" onClick={() => onAppend(track)}>
                          <ListPlus className="size-4 text-[var(--ferro-muted)]" />
                        </button>
                      ) : null}
                      {onStar ? (
                        <button type="button" aria-label={`${track.starred ? "Unstar" : "Star"} ${track.title}`} className="rounded p-2 hover:bg-white/10 [@media(hover:hover)]:p-1 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100" onClick={() => onStar(track)}>
                          <Star className={cn("size-4", track.starred ? "text-[var(--ferro-yellow)]" : "text-[var(--ferro-muted)]")} />
                        </button>
                      ) : null}
                      {onRemove ? (
                        <button type="button" aria-label={`Remove ${track.title}`} className="rounded p-2 hover:bg-white/10 [@media(hover:hover)]:p-1 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100" onClick={() => onRemove(index)}>
                          <Trash2 className="size-4 text-[var(--ferro-muted)]" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
