"use client";

import { useRef, useState, type ReactNode } from "react";

import { CoverArt } from "@/components/cover-art";
import { Button } from "@/components/ui/button";
import { SongList } from "@/components/song-list";
import type { AlbumItem, ArtistItem, PlayerCommand, PlayerData, PlayerSnapshot, Track } from "@/lib/ferrosonic/types";
import { cn } from "@/lib/utils";

export function LibraryPage({
  snapshot,
  busy,
  send,
}: {
  snapshot: PlayerSnapshot;
  busy: boolean;
  send: (cmd: PlayerCommand) => Promise<PlayerData | undefined>;
}) {
  const [query, setQuery] = useState("");
  const [artistId, setArtistId] = useState<string | null>(null);
  const [albums, setAlbums] = useState<AlbumItem[]>([]);
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [songs, setSongs] = useState<Track[]>([]);
  const [hits, setHits] = useState<PlayerData["search"]>();
  const [searchPane, setSearchPane] = useState<"artists" | "albums" | "songs">("songs");
  const [searchAlbum, setSearchAlbum] = useState<AlbumItem | null>(null);
  const [loading, setLoading] = useState<"search" | "artist" | "album" | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const requestId = useRef(0);

  const artists = snapshot.library.artists;

  async function openArtist(artist: ArtistItem) {
    const currentRequest = ++requestId.current;
    setHits(undefined);
    setSearchAlbum(null);
    setArtistId(artist.id);
    setAlbumId(null);
    setAlbums([]);
    setSongs([]);
    setLoading("artist");
    setLoadFailed(false);
    const data = await send({ type: "LoadArtist", id: artist.id });
    if (currentRequest !== requestId.current) return;
    setAlbums(data?.albums ?? []);
    setLoadFailed(data == null);
    setLoading(null);
  }

  async function openAlbum(album: AlbumItem) {
    const currentRequest = ++requestId.current;
    setAlbumId(album.id);
    setSongs([]);
    setLoading("album");
    setLoadFailed(false);
    if (hits) {
      setSearchAlbum(album);
      setSearchPane("songs");
    }
    const data = await send({ type: "LoadAlbum", id: album.id });
    if (currentRequest !== requestId.current) return;
    setSongs(data?.songs ?? []);
    setLoadFailed(data == null);
    setLoading(null);
  }

  async function search() {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) return;
    const currentRequest = ++requestId.current;
    setHits({ artists: [], albums: [], songs: [] });
    setSearchAlbum(null);
    setSearchPane("songs");
    setArtistId(null);
    setAlbumId(null);
    setSongs([]);
    setLoading("search");
    setLoadFailed(false);
    const data = await send({ type: "Search", query: trimmedQuery });
    if (currentRequest !== requestId.current) return;
    setHits(data?.search ?? { artists: [], albums: [], songs: [] });
    setLoadFailed(data == null);
    setLoading(null);
  }

  function clearSearch() {
    requestId.current += 1;
    setHits(undefined);
    setSearchAlbum(null);
    setAlbumId(null);
    setSongs([]);
    setLoading(null);
    setLoadFailed(false);
  }

  function backLibrary() {
    requestId.current += 1;
    setLoading(null);
    setLoadFailed(false);
    if (albumId) {
      setAlbumId(null);
      setSongs([]);
      return;
    }
    setArtistId(null);
    setAlbums([]);
    setSongs([]);
  }

  function playSongs(list: Track[], index: number) {
    void send({ type: "Enqueue", songs: list, mode: { kind: "replace", playFrom: index } });
  }

  async function toggleStar(track: Track) {
    const data = await send({ type: "ToggleStar", id: track.id });
    const star = data?.starred;
    if (!star) return;
    const update = (item: Track) => (item.id === star.id ? { ...item, starred: star.starred } : item);
    setSongs((current) => current.map(update));
    setHits((current) => (current ? { ...current, songs: current.songs.map(update) } : current));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void search();
          }}
          aria-label="Search artists, albums, and songs"
          placeholder="Search artists, albums, songs"
          className="h-11 min-w-0 flex-1 rounded-md border border-white/10 bg-black/20 px-3 text-base outline-none focus:border-[var(--ferro-cyan)]"
        />
        <Button variant="outline" size="sm" disabled={busy || !query.trim()} onClick={() => void search()}>
          {busy ? "Working…" : "Search"}
        </Button>
        {hits ? (
          <Button variant="ghost" size="sm" onClick={clearSearch}>
            Library
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void send({ type: "ShuffleLibrary" })}>
          Shuffle library
        </Button>
        {snapshot.library.folders.length > 0 ? (
          <select
            className="h-11 w-full rounded-md border border-white/10 bg-black/20 px-2 text-base sm:w-auto"
            value={snapshot.settings.musicFolderId ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              void send({ type: "SetMusicFolder", id: value === "" ? null : Number(value) });
            }}
          >
            <option value="">All libraries</option>
            {snapshot.library.folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {hits ? (
        <div className="space-y-3">
          <div className="flex gap-1 md:hidden">
            {(["artists", "albums", "songs"] as const).map((pane) => (
              <button
                key={pane}
                type="button"
                onClick={() => setSearchPane(pane)}
                className={cn(
                  "h-10 flex-1 rounded-md text-sm capitalize",
                  searchPane === pane ? "bg-[var(--ferro-cyan)]/15 text-[var(--ferro-cyan)]" : "text-[var(--ferro-muted)]",
                )}
              >
                {pane} <span className="font-mono text-xs opacity-70">{hits[pane].length}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <Column title={`Artists (${hits.artists.length})`} className={searchPane === "artists" ? undefined : "max-md:hidden"}>
              <NameList
                rows={hits.artists.map((artist) => ({
                  id: artist.id,
                  label: artist.name,
                  detail: artist.albumCount != null ? `${artist.albumCount} albums` : undefined,
                  coverArtId: artist.coverArtId,
                }))}
                empty={loading === "search" ? "Searching artists…" : loadFailed ? "Search failed." : "No matching artists."}
                selected={artistId}
                onPick={(id) => {
                  const artist = hits.artists.find((item) => item.id === id);
                  if (artist) void openArtist(artist);
                }}
              />
            </Column>
            <Column title={`Albums (${hits.albums.length})`} className={searchPane === "albums" ? undefined : "max-md:hidden"}>
              <NameList
                rows={hits.albums.map((album) => ({
                  id: album.id,
                  label: album.name,
                  detail: [album.artist, album.year, album.genre].filter(Boolean).join(" · ") || undefined,
                  coverArtId: album.coverArtId,
                }))}
                empty={loading === "search" ? "Searching albums…" : loadFailed ? "Search failed." : "No matching albums."}
                selected={albumId}
                onPick={(id) => {
                  const album = hits.albums.find((item) => item.id === id);
                  if (album) void openAlbum(album);
                }}
              />
            </Column>
            <Column title={searchAlbum?.name ?? `Songs (${hits.songs.length})`} className={searchPane === "songs" ? undefined : "max-md:hidden"}>
              <SongList
                songs={searchAlbum ? songs : hits.songs}
                empty={
                  loading === "search"
                    ? "Searching songs…"
                    : loading === "album"
                      ? "Loading tracks…"
                      : loadFailed
                        ? "Could not load songs. Try again."
                        : searchAlbum
                          ? "This album has no tracks."
                          : "No matching songs."
                }
                albumNumbers={searchAlbum != null}
                onPlay={(index) => {
                  const list = searchAlbum ? songs : hits.songs;
                  const song = list[index];
                  if (!song) return;
                  playSongs(searchAlbum ? list : [song], searchAlbum ? index : 0);
                }}
                onAppend={(track) => void send({ type: "Enqueue", songs: [track], mode: { kind: "append" } })}
                onStar={(track) => void toggleStar(track)}
              />
            </Column>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-[minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <Column title="Artists" className={artistId ? "max-md:hidden" : undefined}>
            <NameList
              rows={artists.map((artist) => ({
                id: artist.id,
                label: artist.name,
                detail: artist.albumCount != null ? `${artist.albumCount} albums` : undefined,
                coverArtId: artist.coverArtId,
              }))}
              selected={artistId}
              onPick={(id) => {
                const artist = artists.find((item) => item.id === id);
                if (artist) void openArtist(artist);
              }}
            />
          </Column>
          <Column title="Albums" className={!artistId || albumId ? "max-md:hidden" : undefined} onBack={backLibrary}>
            <NameList
              rows={albums.map((album) => ({
                id: album.id,
                label: album.name,
                detail: [album.year, album.songCount != null ? `${album.songCount} songs` : undefined, album.genre]
                  .filter(Boolean)
                  .join(" · "),
                coverArtId: album.coverArtId,
              }))}
              empty={loading === "artist" ? "Loading albums…" : loadFailed ? "Could not load albums. Try again." : "No albums found."}
              selected={albumId}
              onPick={(id) => {
                const album = albums.find((item) => item.id === id);
                if (album) void openAlbum(album);
              }}
            />
          </Column>
          <Column title="Songs" className={albumId ? undefined : "max-md:hidden"} onBack={backLibrary}>
            <SongList
              songs={songs}
              empty={
                loading === "album"
                  ? "Loading tracks…"
                  : loadFailed
                    ? "Could not load tracks. Try again."
                    : albumId
                      ? "This album has no tracks."
                      : "Open an album to see its tracks."
              }
              albumNumbers
              currentId={snapshot.nowPlaying.song?.id}
              onPlay={(index) => playSongs(songs, index)}
              onAppend={(track) => void send({ type: "Enqueue", songs: [track], mode: { kind: "append" } })}
              onStar={(track) => void toggleStar(track)}
            />
          </Column>
        </div>
      )}
    </div>
  );
}

function Column({
  title,
  children,
  className,
  onBack,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  onBack?: () => void;
}) {
  return (
    <section className={cn("ferro-panel p-4", className)}>
      <div className="mb-3 flex items-center gap-2">
        {onBack ? (
          <button type="button" onClick={onBack} className="rounded-md px-2 py-2 text-sm text-[var(--ferro-cyan)] md:hidden">
            Back
          </button>
        ) : null}
        <h2 className="font-display text-lg tracking-[-0.02em]">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function NameList({
  rows,
  selected,
  onPick,
  empty = "Nothing here.",
}: {
  rows: { id: string; label: string; detail?: string; coverArtId?: string }[];
  selected: string | null;
  onPick: (id: string) => void;
  empty?: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-[var(--ferro-muted)]" role="status">{empty}</p>;
  return (
    <ul className="flex flex-col gap-1">
      {rows.map((row) => (
        <li key={row.id}>
          <button
            type="button"
            onClick={() => onPick(row.id)}
            className={cn(
              "w-full rounded-md px-2.5 py-3 text-left hover:bg-white/5 [@media(hover:hover)]:py-2",
              selected === row.id && "bg-[var(--ferro-cyan)]/15 text-[var(--ferro-cyan)]",
            )}
          >
            <span className="flex min-w-0 items-center gap-3">
              {row.coverArtId ? <CoverArt id={row.coverArtId} size={96} className="size-10 shrink-0 rounded" /> : null}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{row.label}</span>
                {row.detail ? <span className="block truncate text-xs text-[var(--ferro-muted)]">{row.detail}</span> : null}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
