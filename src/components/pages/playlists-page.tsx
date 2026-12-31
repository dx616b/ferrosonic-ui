"use client";

import { useEffect, useRef, useState } from "react";

import { CoverArt } from "@/components/cover-art";
import { Button } from "@/components/ui/button";
import { SongList } from "@/components/song-list";
import type { PlayerCommand, PlayerData, PlayerSnapshot, Track } from "@/lib/ferrosonic/types";
import { cn } from "@/lib/utils";

export function PlaylistsPage({
  snapshot,
  busy,
  send,
}: {
  snapshot: PlayerSnapshot;
  busy: boolean;
  send: (cmd: PlayerCommand) => Promise<PlayerData | undefined>;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [songs, setSongs] = useState<Track[]>([]);
  const [rename, setRename] = useState("");
  const [query, setQuery] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const requestId = useRef(0);
  const busyRef = useRef(busy);
  const playlists = snapshot.library.playlists;
  const current = playlists.find((playlist) => playlist.id === selected) ?? null;
  const filteredPlaylists = playlists.filter((playlist) =>
    `${playlist.name} ${playlist.owner ?? ""}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    const refresh = () => {
      if (!busyRef.current && document.visibilityState === "visible") void send({ type: "RefreshPlaylists" });
    };
    refresh();
    const id = setInterval(refresh, 15_000);
    return () => clearInterval(id);
  }, [send]);

  async function open(id: string) {
    const currentRequest = ++requestId.current;
    setSelected(id);
    setSongs([]);
    setLoading(true);
    setLoadFailed(false);
    setConfirmDelete(false);
    const playlist = playlists.find((item) => item.id === id);
    setRename(playlist?.name ?? "");
    const data = await send({ type: "LoadPlaylist", id });
    if (currentRequest !== requestId.current) return;
    setSongs(data?.songs ?? []);
    setLoadFailed(data == null);
    setLoading(false);
  }

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(12rem,0.8fr)_minmax(0,1.2fr)]">
      <section className={cn("ferro-panel p-4", selected && "max-md:hidden")}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg">Playlists</h2>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void send({ type: "RefreshPlaylists" })}>
            {busy ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search playlists"
          placeholder="Search playlists"
          className="mb-3 h-10 w-full rounded-md border border-white/10 bg-black/20 px-3 text-sm outline-none focus:border-[var(--ferro-cyan)]"
        />
        <ul className="flex flex-col gap-1">
          {playlists.length === 0 ? (
            <li className="text-sm text-[var(--ferro-muted)]" role="status">No playlists.</li>
          ) : filteredPlaylists.length === 0 ? (
            <li className="text-sm text-[var(--ferro-muted)]" role="status">No playlists match “{query}”.</li>
          ) : null}
          {filteredPlaylists.map((playlist) => (
            <li key={playlist.id}>
              <button
                type="button"
                onClick={() => void open(playlist.id)}
                className={cn(
                  "w-full rounded-md px-2.5 py-3 text-left hover:bg-white/5 [@media(hover:hover)]:py-2",
                  selected === playlist.id && "bg-[var(--ferro-cyan)]/15 text-[var(--ferro-cyan)]",
                )}
              >
                <span className="flex items-center gap-3">
                  {playlist.coverArtId ? <CoverArt id={playlist.coverArtId} size={96} className="size-10 shrink-0 rounded" /> : null}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{playlist.name}</span>
                    <span className="block truncate text-xs text-[var(--ferro-muted)]">
                      {playlist.songCount} songs{playlist.owner ? ` · ${playlist.owner}` : ""}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className={cn("ferro-panel p-4", !selected && "max-md:hidden")}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              className="shrink-0 rounded-md px-2 py-2 text-sm text-[var(--ferro-cyan)] md:hidden"
              onClick={() => {
                requestId.current += 1;
                setSelected(null);
                setSongs([]);
                setLoading(false);
                setLoadFailed(false);
              }}
            >
              Playlists
            </button>
            <h2 className="truncate font-display text-xl">{current?.name ?? "Songs"}</h2>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || songs.length === 0}
            onClick={() => void send({ type: "Enqueue", songs, mode: { kind: "replace", playFrom: 0 } })}
          >
            Play
          </Button>
        </div>
        <SongList
          songs={songs}
          empty={loading ? "Loading playlist…" : loadFailed ? "Could not load playlist. Try again." : selected ? "This playlist is empty." : "Select a playlist."}
          currentId={snapshot.nowPlaying.song?.id}
          onPlay={(index) => void send({ type: "Enqueue", songs, mode: { kind: "replace", playFrom: index } })}
          onAppend={(track) => void send({ type: "Enqueue", songs: [track], mode: { kind: "append" } })}
          onRemove={
            current
              ? (index) => {
                  void send({ type: "RemovePlaylistSong", playlistId: current.id, index }).then(() => open(current.id));
                }
              : undefined
          }
        />
        {current ? (
          <div className="mt-4 space-y-2 border-t border-white/10 pt-4">
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const next = rename.trim();
                if (!next) return;
                void send({ type: "RenamePlaylist", id: current.id, name: next });
              }}
            >
              <input
                value={rename}
                onChange={(event) => setRename(event.target.value)}
                className="h-11 min-w-0 flex-1 rounded-md border border-white/10 bg-black/20 px-3 text-base outline-none focus:border-[var(--ferro-cyan)]"
              />
              <Button type="submit" variant="outline" size="sm" disabled={busy}>
                Rename
              </Button>
            </form>
            {confirmDelete ? (
              <div className="flex gap-2 text-sm">
                <span className="text-[var(--ferro-warn)]">Delete {current.name}?</span>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    requestId.current += 1;
                    void send({ type: "DeletePlaylist", id: current.id });
                    setSelected(null);
                    setSongs([]);
                    setLoading(false);
                    setLoadFailed(false);
                    setConfirmDelete(false);
                  }}
                >
                  Delete
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
                Delete playlist
              </Button>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
