"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Search, Shuffle } from "lucide-react";

import { CoverArt } from "@/components/cover-art";
import { Button } from "@/components/ui/button";
import { SongList } from "@/components/song-list";
import type { AlbumItem, ArtistItem, PlayerCommand, PlayerData, PlayerSnapshot, Track } from "@/lib/ferrosonic/types";
import { cn } from "@/lib/utils";

const ALBUM_PAGE_SIZE = 80;
const ARTIST_PAGE_SIZE = 80;

type BrowseMode = "albums" | "artists";
type SearchResults = NonNullable<PlayerData["search"]>;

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
  const [mode, setMode] = useState<BrowseMode>("albums");
  const [albums, setAlbums] = useState<AlbumItem[]>([]);
  const [hasMoreAlbums, setHasMoreAlbums] = useState(false);
  const [artist, setArtist] = useState<ArtistItem | null>(null);
  const [artistAlbums, setArtistAlbums] = useState<AlbumItem[]>([]);
  const [album, setAlbum] = useState<AlbumItem | null>(null);
  const [songs, setSongs] = useState<Track[]>([]);
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState<"albums" | "more" | "artist" | "album" | "search" | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [visibleArtistCount, setVisibleArtistCount] = useState(ARTIST_PAGE_SIZE);
  const requestId = useRef(0);
  const artists = snapshot.library.artists;

  useEffect(() => {
    let mounted = true;
    const currentRequest = ++requestId.current;
    setAlbums([]);
    setHasMoreAlbums(false);
    setLoading("albums");
    setLoadFailed(false);
    void send({ type: "BrowseAlbums", offset: 0, size: ALBUM_PAGE_SIZE }).then((data) => {
      if (!mounted || currentRequest !== requestId.current) return;
      const page = data?.albums ?? [];
      setAlbums(page);
      setHasMoreAlbums(page.length === ALBUM_PAGE_SIZE);
      setLoadFailed(data == null);
      setLoading(null);
    });
    return () => {
      mounted = false;
    };
  }, [send, snapshot.settings.musicFolderId]);

  async function loadMoreAlbums() {
    if (loading || !hasMoreAlbums) return;
    const currentRequest = ++requestId.current;
    setLoading("more");
    setLoadFailed(false);
    const data = await send({ type: "BrowseAlbums", offset: albums.length, size: ALBUM_PAGE_SIZE });
    if (currentRequest !== requestId.current) return;
    const page = data?.albums ?? [];
    setAlbums((current) => [...current, ...page]);
    setHasMoreAlbums(page.length === ALBUM_PAGE_SIZE);
    setLoadFailed(data == null);
    setLoading(null);
  }

  async function searchCatalog() {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) return;
    const currentRequest = ++requestId.current;
    setArtist(null);
    setAlbum(null);
    setArtistAlbums([]);
    setSongs([]);
    setSearchResults({ artists: [], albums: [], songs: [] });
    setLoading("search");
    setLoadFailed(false);
    const data = await send({ type: "Search", query: trimmedQuery });
    if (currentRequest !== requestId.current) return;
    setSearchResults(data?.search ?? { artists: [], albums: [], songs: [] });
    setLoadFailed(data == null);
    setLoading(null);
  }

  function clearSearch() {
    requestId.current += 1;
    setSearchResults(null);
    setQuery("");
    setArtist(null);
    setAlbum(null);
    setArtistAlbums([]);
    setSongs([]);
    setLoading(null);
    setLoadFailed(false);
  }

  function goToSearchResults() {
    requestId.current += 1;
    setArtist(null);
    setAlbum(null);
    setArtistAlbums([]);
    setSongs([]);
    setLoading(null);
    setLoadFailed(false);
  }

  function goHome() {
    requestId.current += 1;
    clearSearch();
    setMode("albums");
  }

  async function openArtist(nextArtist: ArtistItem) {
    const currentRequest = ++requestId.current;
    setArtist(nextArtist);
    setAlbum(null);
    setSongs([]);
    setArtistAlbums([]);
    setVisibleArtistCount(ARTIST_PAGE_SIZE);
    setLoading("artist");
    setLoadFailed(false);
    const data = await send({ type: "LoadArtist", id: nextArtist.id });
    if (currentRequest !== requestId.current) return;
    setArtistAlbums(data?.albums ?? []);
    setLoadFailed(data == null);
    setLoading(null);
  }

  async function openAlbum(nextAlbum: AlbumItem) {
    const currentRequest = ++requestId.current;
    setAlbum(nextAlbum);
    setSongs([]);
    setLoading("album");
    setLoadFailed(false);
    const data = await send({ type: "LoadAlbum", id: nextAlbum.id });
    if (currentRequest !== requestId.current) return;
    setSongs(data?.songs ?? []);
    setLoadFailed(data == null);
    setLoading(null);
  }

  function backToArtist() {
    requestId.current += 1;
    setAlbum(null);
    setSongs([]);
    setLoading(null);
    setLoadFailed(false);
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
    setSearchResults((current) => (current ? { ...current, songs: current.songs.map(update) } : current));
  }

  const browsingArtist = artist !== null;
  const searching = searchResults !== null;
  const currentArtistName = artist?.name;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl tracking-[-0.03em]">Library</h2>
          <p className="mt-1 text-sm text-[var(--ferro-muted)]">
            {snapshot.library.artists.length.toLocaleString()} artists · {albums.length.toLocaleString()} albums loaded
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void send({ type: "ShuffleLibrary" })}>
          <Shuffle className="size-3.5" /> Shuffle library
        </Button>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 focus-within:border-[var(--ferro-cyan)]">
          <Search className="size-4 shrink-0 text-[var(--ferro-muted)]" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void searchCatalog();
            }}
            aria-label="Search artists, albums, and songs"
            placeholder="Search artists, albums, songs"
            className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[var(--ferro-muted)]"
          />
          <Button size="sm" disabled={busy || !query.trim()} onClick={() => void searchCatalog()}>
            Search
          </Button>
        </div>
        {searching ? (
          <Button variant="ghost" size="sm" onClick={clearSearch}>Clear search</Button>
        ) : null}
        {snapshot.library.folders.length > 0 ? (
          <select
            aria-label="Music library"
            className="h-11 w-full rounded-md border border-white/10 bg-black/20 px-3 text-sm sm:w-auto"
            value={snapshot.settings.musicFolderId ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              void send({ type: "SetMusicFolder", id: value === "" ? null : Number(value) });
            }}
          >
            <option value="">All libraries</option>
            {snapshot.library.folders.map((folder) => (
              <option key={folder.id} value={folder.id}>{folder.name}</option>
            ))}
          </select>
        ) : null}
      </div>

      <nav aria-label="Library location" className="flex flex-wrap items-center gap-1 text-sm">
        <button type="button" className="rounded px-1 py-1 text-[var(--ferro-cyan)] hover:bg-white/5" onClick={goHome}>Library</button>
        {searching ? (
          <>
            <ChevronRight className="size-3.5 text-[var(--ferro-muted)]" aria-hidden />
            {browsingArtist || album ? (
              <button type="button" className="rounded px-1 py-1 text-[var(--ferro-cyan)] hover:bg-white/5" onClick={goToSearchResults}>
                Search: {query.trim()}
              </button>
            ) : <span className="text-[var(--ferro-muted)]">Search: {query.trim()}</span>}
          </>
        ) : null}
        {browsingArtist ? (
          <>
            <ChevronRight className="size-3.5 text-[var(--ferro-muted)]" aria-hidden />
            {album ? (
              <button type="button" className="rounded px-1 py-1 text-[var(--ferro-cyan)] hover:bg-white/5" onClick={backToArtist}>{currentArtistName}</button>
            ) : <span className="text-[var(--ferro-muted)]">{currentArtistName}</span>}
          </>
        ) : null}
        {album ? (
          <>
            <ChevronRight className="size-3.5 text-[var(--ferro-muted)]" aria-hidden />
            <span className="min-w-0 break-words text-[var(--ferro-muted)]">{album.name}</span>
          </>
        ) : null}
      </nav>

      {album ? (
        <AlbumDetail
          album={album}
          songs={songs}
          loading={loading === "album"}
          failed={loadFailed}
          currentId={snapshot.nowPlaying.song?.id}
          busy={busy}
          onBack={backToArtist}
          backLabel={searching ? "Back to search results" : browsingArtist ? "Back to artist" : "Back to albums"}
          onPlay={playSongs}
          onAppend={(track) => void send({ type: "Enqueue", songs: [track], mode: { kind: "append" } })}
          onStar={(track) => void toggleStar(track)}
        />
      ) : browsingArtist ? (
        <section className="space-y-4">
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 sm:p-4">
            <CoverArt id={artist.coverArtId} size={160} alt={`${artist.name} cover art`} className="size-16 shrink-0 rounded-lg sm:size-20" />
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[0.14em] text-[var(--ferro-muted)]">Artist</p>
              <h3 className="break-words font-display text-xl">{artist.name}</h3>
              <p className="text-sm text-[var(--ferro-muted)]">{artist.albumCount ?? artistAlbums.length} albums</p>
            </div>
          </div>
          {loading === "artist" ? <StatusMessage>Loading albums…</StatusMessage> : loadFailed ? <StatusMessage>Could not load albums. Try again.</StatusMessage> : (
            <AlbumGrid albums={artistAlbums} empty="No albums found for this artist." onPick={(item) => void openAlbum(item)} />
          )}
        </section>
      ) : searching ? (
        <SearchResults
          results={searchResults}
          loading={loading === "search"}
          failed={loadFailed}
          currentId={snapshot.nowPlaying.song?.id}
          onArtist={(item) => void openArtist(item)}
          onAlbum={(item) => void openAlbum(item)}
          onPlaySong={(track) => playSongs([track], 0)}
          onAppend={(track) => void send({ type: "Enqueue", songs: [track], mode: { kind: "append" } })}
          onStar={(track) => void toggleStar(track)}
        />
      ) : (
        <>
          <div className="flex gap-1 border-b border-white/10">
            {(["albums", "artists"] as const).map((nextMode) => (
              <button
                key={nextMode}
                type="button"
                aria-pressed={mode === nextMode}
                onClick={() => setMode(nextMode)}
                className={cn(
                  "rounded-t-md px-4 py-2 text-sm capitalize transition-colors",
                  mode === nextMode ? "border-b-2 border-[var(--ferro-cyan)] text-[var(--ferro-cyan)]" : "text-[var(--ferro-muted)] hover:text-[var(--ferro-text)]",
                )}
              >
                {nextMode}
              </button>
            ))}
          </div>
          {mode === "albums" ? (
            <section className="space-y-4">
              {loading === "albums" ? <StatusMessage>Loading albums…</StatusMessage> : loadFailed && albums.length === 0 ? <StatusMessage>Could not load albums. Try again.</StatusMessage> : (
                <AlbumGrid albums={albums} empty="No albums found." onPick={(item) => void openAlbum(item)} />
              )}
              {hasMoreAlbums ? (
                <div className="flex justify-center">
                  <Button variant="outline" disabled={loading === "more" || busy} onClick={() => void loadMoreAlbums()}>
                    {loading === "more" ? "Loading…" : "Load more albums"}
                  </Button>
                </div>
              ) : null}
            </section>
          ) : (
            <section className="space-y-4">
              {artists.length === 0 ? <StatusMessage>No artists found.</StatusMessage> : (
                <ArtistGrid artists={artists.slice(0, visibleArtistCount)} onPick={(item) => void openArtist(item)} />
              )}
              {visibleArtistCount < artists.length ? (
                <div className="flex justify-center">
                  <Button variant="outline" onClick={() => setVisibleArtistCount((count) => count + ARTIST_PAGE_SIZE)}>
                    Show more artists
                  </Button>
                </div>
              ) : null}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function AlbumGrid({ albums, empty, onPick }: { albums: AlbumItem[]; empty: string; onPick: (album: AlbumItem) => void }) {
  if (albums.length === 0) return <StatusMessage>{empty}</StatusMessage>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
      {albums.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onPick(item)}
          className="group min-w-0 rounded-xl border border-white/10 bg-white/[0.025] p-2 text-left transition-colors hover:border-[var(--ferro-cyan)]/40 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <CoverArt id={item.coverArtId} size={320} alt={`${item.name} cover art`} className="w-full rounded-lg" />
          <span className="mt-2 block min-h-[2.5rem] break-words text-sm font-medium leading-snug group-hover:text-[var(--ferro-cyan)]">{item.name}</span>
          <span className="mt-0.5 block break-words text-xs text-[var(--ferro-muted)]">{item.artist ?? "Unknown artist"}</span>
          <span className="mt-1 block min-h-[1rem] break-words text-[10px] text-[var(--ferro-muted)]">
            {[item.year, item.genre].filter(Boolean).join(" · ")}
          </span>
        </button>
      ))}
    </div>
  );
}

function ArtistGrid({ artists, onPick }: { artists: ArtistItem[]; onPick: (artist: ArtistItem) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
      {artists.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onPick(item)}
          className="group min-w-0 rounded-xl border border-white/10 bg-white/[0.025] p-2 text-left transition-colors hover:border-[var(--ferro-cyan)]/40 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <CoverArt id={item.coverArtId} size={320} alt={`${item.name} cover art`} className="w-full rounded-lg" />
          <span className="mt-2 block min-h-[2.5rem] break-words text-sm font-medium leading-snug group-hover:text-[var(--ferro-cyan)]">{item.name}</span>
          <span className="mt-0.5 block text-xs text-[var(--ferro-muted)]">{item.albumCount ?? ""} albums</span>
        </button>
      ))}
    </div>
  );
}

function AlbumDetail({
  album,
  songs,
  loading,
  failed,
  currentId,
  busy,
  onBack,
  backLabel,
  onPlay,
  onAppend,
  onStar,
}: {
  album: AlbumItem;
  songs: Track[];
  loading: boolean;
  failed: boolean;
  currentId?: string | null;
  busy: boolean;
  onBack: () => void;
  backLabel: string;
  onPlay: (songs: Track[], index: number) => void;
  onAppend: (track: Track) => void;
  onStar: (track: Track) => void;
}) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-3 sm:p-5">
        <CoverArt id={album.coverArtId} size={400} alt={`${album.name} cover art`} className="size-24 shrink-0 rounded-xl sm:size-36" />
        <div className="min-w-0 flex-1">
          <p className="text-xs uppercase tracking-[0.14em] text-[var(--ferro-muted)]">Album</p>
          <h3 className="break-words font-display text-2xl leading-tight sm:text-3xl">{album.name}</h3>
          <p className="mt-1 break-words text-sm text-[var(--ferro-cyan)]">{album.artist ?? "Unknown artist"}</p>
          <p className="mt-1 break-words text-xs text-[var(--ferro-muted)]">
            {[album.year, album.genre, album.songCount != null ? `${album.songCount} tracks` : undefined].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Button variant="outline" disabled={busy || songs.length === 0} onClick={() => onPlay(songs, 0)}>Play album</Button>
      </div>
      {loading ? <StatusMessage>Loading tracks…</StatusMessage> : failed && songs.length === 0 ? <StatusMessage>Could not load album tracks. Try again.</StatusMessage> : (
        <SongList
          songs={songs}
          empty="This album has no tracks."
          albumNumbers
          currentId={currentId}
          onPlay={(index) => onPlay(songs, index)}
          onAppend={onAppend}
          onStar={onStar}
        />
      )}
      <button type="button" onClick={onBack} className="text-sm text-[var(--ferro-cyan)] hover:underline">{backLabel}</button>
    </section>
  );
}

function SearchResults({
  results,
  loading,
  failed,
  currentId,
  onArtist,
  onAlbum,
  onPlaySong,
  onAppend,
  onStar,
}: {
  results: SearchResults;
  loading: boolean;
  failed: boolean;
  currentId?: string | null;
  onArtist: (artist: ArtistItem) => void;
  onAlbum: (album: AlbumItem) => void;
  onPlaySong: (track: Track) => void;
  onAppend: (track: Track) => void;
  onStar: (track: Track) => void;
}) {
  const total = results.artists.length + results.albums.length + results.songs.length;
  if (loading) return <StatusMessage>Searching Navidrome…</StatusMessage>;
  if (failed && total === 0) return <StatusMessage>Search failed. Check the Navidrome connection and try again.</StatusMessage>;
  if (total === 0) return <StatusMessage>No matching artists, albums, or songs.</StatusMessage>;
  return (
    <div className="space-y-7">
      {results.artists.length > 0 ? (
        <section className="space-y-3">
          <SectionHeading title="Artists" count={results.artists.length} />
          <ArtistGrid artists={results.artists} onPick={onArtist} />
        </section>
      ) : null}
      {results.albums.length > 0 ? (
        <section className="space-y-3">
          <SectionHeading title="Albums" count={results.albums.length} />
          <AlbumGrid albums={results.albums} empty="No matching albums." onPick={onAlbum} />
        </section>
      ) : null}
      {results.songs.length > 0 ? (
        <section className="space-y-3">
          <SectionHeading title="Songs" count={results.songs.length} />
          <SongList
            songs={results.songs}
            empty="No matching songs."
            currentId={currentId}
            onPlay={(index) => onPlaySong(results.songs[index]!)}
            onAppend={onAppend}
            onStar={onStar}
          />
        </section>
      ) : null}
    </div>
  );
}

function SectionHeading({ title, count }: { title: string; count: number }) {
  return <h3 className="font-display text-lg">{title} <span className="font-mono text-xs text-[var(--ferro-muted)]">{count}</span></h3>;
}

function StatusMessage({ children }: { children: ReactNode }) {
  return <p role="status" className="rounded-lg border border-white/10 bg-white/[0.025] px-4 py-8 text-center text-sm text-[var(--ferro-muted)]">{children}</p>;
}
