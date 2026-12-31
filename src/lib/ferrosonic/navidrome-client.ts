import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { AsyncEntry } from "@napi-rs/keyring";
import { parse as parseToml } from "smol-toml";

import type {
  AlbumItem,
  ArtistItem,
  LibraryLists,
  PlayerCommand,
  PlayerData,
  PlayerSettings,
  PlaylistItem,
  Track,
} from "./types";

const API_VERSION = "1.16.1";
const CLIENT_NAME = "ferrosonic-web";
const KEYRING_SERVICE = "ferrosonic";
const LIBRARY_CACHE_MS = 30_000;

interface NavidromeLibraryResult {
  library: LibraryLists;
  warnings: string[];
}

let libraryCache: { key: string; expiresAt: number; value: NavidromeLibraryResult } | null = null;
let libraryFailure: { key: string; expiresAt: number; error: Error } | null = null;
let libraryRequest: { key: string; promise: Promise<NavidromeLibraryResult> } | null = null;
let libraryEpoch = 0;

type JsonObject = Record<string, unknown>;

function object(value: unknown): JsonObject | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as JsonObject;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function number(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function rows(value: unknown): JsonObject[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const row = object(item);
    return row ? [row] : [];
  });
}

function resultOr<T>(result: PromiseSettledResult<T>, label: string, warnings: string[], fallback: T): T {
  if (result.status === "fulfilled") return result.value;
  const reason = result.reason instanceof Error ? result.reason.message : "request failed";
  warnings.push(`${label}: ${reason}`);
  return fallback;
}

function mapTrack(raw: JsonObject): Track {
  const starred = raw.starred;
  return {
    id: String(raw.id ?? ""),
    title: String(raw.title ?? raw.name ?? "Untitled"),
    artist: text(raw.artist),
    album: text(raw.album),
    genre: text(raw.genre),
    coverArtId: text(raw.coverArt),
    duration: number(raw.duration),
    track: number(raw.track),
    starred: starred === true || (typeof starred === "string" && starred !== "0"),
    bitRate: number(raw.bitRate),
    suffix: text(raw.suffix),
    samplingRate: number(raw.samplingRate),
    streamUrl: text(raw.streamUrl) ?? text(raw.radio_stream_url),
  };
}

function mapArtist(raw: JsonObject): ArtistItem {
  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? "Unknown artist"),
    albumCount: number(raw.albumCount),
    coverArtId: text(raw.coverArt),
  };
}

function mapAlbum(raw: JsonObject): AlbumItem {
  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? "Untitled"),
    artist: text(raw.artist),
    artistId: text(raw.artistId),
    songCount: number(raw.songCount),
    year: number(raw.year),
    duration: number(raw.duration),
    genre: text(raw.genre),
    coverArtId: text(raw.coverArt),
  };
}

function mapPlaylist(raw: JsonObject): PlaylistItem {
  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? "Playlist"),
    songCount: number(raw.songCount) ?? 0,
    duration: number(raw.duration),
    owner: text(raw.owner),
    coverArtId: text(raw.coverArt),
  };
}

function mapFolder(raw: JsonObject) {
  const id = number(raw.id);
  return id == null ? null : { id, name: String(raw.name ?? "Library") };
}

function cacheKey(settings: PlayerSettings): string {
  return `${settings.baseUrl}\n${settings.username}\n${settings.musicFolderId ?? ""}`;
}

async function readPlayerConfig(settings: PlayerSettings): Promise<JsonObject | null> {
  const configRoot = process.env.FERROSONIC_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "ferrosonic");
  try {
    const source = await readFile(join(configRoot, "config.toml"), "utf8");
    const config = object(parseToml(source));
    if (!config) throw new Error("invalid config shape");
    const baseUrl = text(config.BaseURL);
    const username = text(config.Username);
    if ((baseUrl && baseUrl !== settings.baseUrl) || (username && username !== settings.username)) return null;
    return config;
  } catch (error) {
    if (object(error)?.code === "ENOENT") return null;
    throw new Error("Could not read Ferrosonic's server configuration.");
  }
}

function firstSecretLine(source: string): string {
  return source.split("\n", 1)[0]?.replace(/\r$/, "") ?? "";
}

async function runPasswordEval(value: unknown): Promise<string> {
  let file: string;
  let args: string[];
  if (typeof value === "string") {
    file = "/bin/sh";
    args = ["-c", value];
  } else if (Array.isArray(value) && value.length > 0 && value.every((part) => typeof part === "string")) {
    file = value[0] as string;
    args = value.slice(1) as string[];
  } else {
    throw new Error("Ferrosonic's PasswordEval setting is invalid.");
  }
  const output = await new Promise<string>((resolve, reject) => {
    const child = execFile(/*turbopackIgnore: true*/ file, args, { encoding: "utf8", timeout: 30_000, maxBuffer: 64 * 1024 }, (error, stdout) => {
      if (error) reject(new Error("Ferrosonic's PasswordEval command failed."));
      else resolve(stdout);
    });
    child.stdin?.end();
  });
  const password = firstSecretLine(output);
  if (!password) throw new Error("Ferrosonic's PasswordEval command returned an empty password.");
  return password;
}

async function getKeyringPassword(settings: PlayerSettings): Promise<string | null> {
  const account = `${settings.username}@${settings.baseUrl}`;
  const options = process.platform === "linux" ? { linux: { store: "secret-service" as const } } : undefined;
  const entry = new AsyncEntry(KEYRING_SERVICE, account, options);
  return entry.getPassword();
}

async function getPassword(settings: PlayerSettings): Promise<string> {
  const environmentPassword = process.env.FERROSONIC_PASSWORD;
  if (environmentPassword) return environmentPassword;

  const config = await readPlayerConfig(settings);
  if (config?.PasswordEval != null) return runPasswordEval(config.PasswordEval);
  const passwordFile = text(config?.PasswordFile);
  if (passwordFile) {
    const filePath = passwordFile.startsWith("~/") ? join(homedir(), passwordFile.slice(2)) : passwordFile;
    const password = firstSecretLine(await readFile(filePath, "utf8"));
    if (!password) throw new Error("Ferrosonic's PasswordFile is empty.");
    return password;
  }
  if (config?.PasswordKeyring === true || !config) {
    const password = await getKeyringPassword(settings);
    if (password) return password;
    if (config?.PasswordKeyring === true) {
      throw new Error("Navidrome password is marked for the OS keychain but is not available there.");
    }
  }
  const inlinePassword = text(config?.Password);
  if (inlinePassword) return inlinePassword;
  throw new Error("Ferrosonic's Navidrome password could not be resolved from its configured source.");
}

class NavidromeClient {
  private constructor(
    private readonly baseUrl: URL,
    private readonly username: string,
    private readonly password: string,
    private readonly musicFolderId: number | null,
  ) {}

  static async connect(settings: PlayerSettings): Promise<NavidromeClient> {
    if (!settings.baseUrl || !settings.username) {
      throw new Error("Set up a Navidrome server in Ferrosonic first.");
    }
    let baseUrl: URL;
    try {
      const normalized = settings.baseUrl.endsWith("/") ? settings.baseUrl : `${settings.baseUrl}/`;
      baseUrl = new URL(normalized);
      if (baseUrl.protocol !== "https:" && baseUrl.protocol !== "http:") throw new Error("unsupported protocol");
    } catch {
      throw new Error("Ferrosonic has an invalid Navidrome server URL.");
    }
    return new NavidromeClient(baseUrl, settings.username, await getPassword(settings), settings.musicFolderId);
  }

  private buildUrl(action: string, params: Array<[string, string]> = [], scoped = false): URL {
    const salt = randomBytes(8).toString("hex");
    const token = createHash("md5").update(this.password + salt).digest("hex");
    const url = new URL(`rest/${action}`, this.baseUrl);
    url.searchParams.set("u", this.username);
    url.searchParams.set("t", token);
    url.searchParams.set("s", salt);
    url.searchParams.set("v", API_VERSION);
    url.searchParams.set("c", CLIENT_NAME);
    url.searchParams.set("f", "json");
    if (scoped && this.musicFolderId != null) url.searchParams.set("musicFolderId", String(this.musicFolderId));
    for (const [key, value] of params) url.searchParams.append(key, value);
    return url;
  }

  async request(action: string, params: Array<[string, string]> = [], scoped = false): Promise<JsonObject> {
    const response = await fetch(this.buildUrl(action, params, scoped), { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`Navidrome returned HTTP ${response.status}.`);
    const body = object(await response.json());
    const payload = object(body?.["subsonic-response"]);
    if (!payload) throw new Error("Navidrome returned an invalid Subsonic response.");
    if (payload.status !== "ok") {
      const error = object(payload.error);
      const code = number(error?.code);
      const message = text(error?.message) ?? "Navidrome rejected the request.";
      throw new Error(code == null ? message : `Navidrome API ${code}: ${message}`);
    }
    return payload;
  }

  async getCoverArt(id: string, size: number): Promise<{ bytes: Uint8Array; contentType: string }> {
    const response = await fetch(this.buildUrl("getCoverArt", [["id", id], ["size", String(size)]]), {
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`Navidrome returned HTTP ${response.status} for cover art.`);
    const contentType = response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    if (!contentType.startsWith("image/")) throw new Error("Navidrome returned a non-image cover-art response.");
    const contentLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > 10 * 1024 * 1024) throw new Error("Cover art image is too large.");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > 10 * 1024 * 1024) throw new Error("Cover art image is too large.");
    return { bytes, contentType };
  }

  async getArtists(): Promise<ArtistItem[]> {
    try {
      const data = object((await this.request("getArtists", [], true)).artists);
      return rows(data?.index).flatMap((bucket) => rows(bucket.artist).map(mapArtist));
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Navidrome API 70:")) return [];
      throw error;
    }
  }

  async getAlbums(artistId: string): Promise<AlbumItem[]> {
    const artist = object((await this.request("getArtist", [["id", artistId]])).artist);
    return rows(artist?.album).map(mapAlbum);
  }

  async getAlbumPage(offset: number, size: number): Promise<AlbumItem[]> {
    const result = object((await this.request("getAlbumList2", [
      ["type", "alphabeticalByName"],
      ["size", String(Math.max(1, Math.min(500, Math.round(size))))],
      ["offset", String(Math.max(0, Math.round(offset)))],
    ], true)).albumList2);
    return rows(result?.album).map(mapAlbum);
  }

  async getAlbumSongs(albumId: string): Promise<Track[]> {
    const album = object((await this.request("getAlbum", [["id", albumId]])).album);
    return rows(album?.song).map(mapTrack);
  }

  async getPlaylistSongs(playlistId: string): Promise<Track[]> {
    const playlist = object((await this.request("getPlaylist", [["id", playlistId]])).playlist);
    return rows(playlist?.entry).map(mapTrack);
  }

  async getPlaylists(): Promise<PlaylistItem[]> {
    const playlists = object((await this.request("getPlaylists")).playlists);
    return rows(playlists?.playlist).map(mapPlaylist);
  }

  async getStarred(): Promise<Track[]> {
    const starred = object((await this.request("getStarred2")).starred2);
    return rows(starred?.song).map(mapTrack);
  }

  async getRandom(): Promise<Track[]> {
    const random = object((await this.request("getRandomSongs", [["size", "500"]], true)).randomSongs);
    return rows(random?.song).map(mapTrack);
  }

  async getRadio(): Promise<Track[]> {
    const radio = object((await this.request("getInternetRadioStations")).internetRadioStations);
    return rows(radio?.internetRadioStation).map(mapTrack);
  }

  async getFolders(): Promise<LibraryLists["folders"]> {
    const folders = object((await this.request("getMusicFolders")).musicFolders);
    return rows(folders?.musicFolder).flatMap((folder) => {
      const mapped = mapFolder(folder);
      return mapped ? [mapped] : [];
    });
  }

  async search(query: string): Promise<NonNullable<PlayerData["search"]>> {
    const result = object((await this.request("search3", [
      ["query", query],
      ["artistCount", "100"],
      ["albumCount", "100"],
      ["songCount", "200"],
    ], true)).searchResult3);
    return {
      artists: rows(result?.artist).map(mapArtist),
      albums: rows(result?.album).map(mapAlbum),
      songs: rows(result?.song).map(mapTrack),
    };
  }

  async getLibrary(): Promise<NavidromeLibraryResult> {
    const results = await Promise.allSettled([
      this.getArtists(),
      this.getPlaylists(),
      this.getStarred(),
      this.getRandom(),
      this.getRadio(),
      this.getFolders(),
    ]);
    const warnings: string[] = [];
    const artists = resultOr(results[0], "Artists", warnings, []);
    const playlists = resultOr(results[1], "Playlists", warnings, []);
    const starred = resultOr(results[2], "Starred songs", warnings, []);
    const random = resultOr(results[3], "Random songs", warnings, []);
    const radio = resultOr(results[4], "Radio stations", warnings, []);
    const folders = resultOr(results[5], "Music folders", warnings, []);
    return { library: { artists, playlists, starred, random, radio, folders }, warnings };
  }

  async setStar(id: string, starred: boolean): Promise<void> {
    await this.request(starred ? "star" : "unstar", [["id", id]]);
  }

  async createPlaylist(name: string, songIds: string[]): Promise<void> {
    await this.request("createPlaylist", [["name", name], ...songIds.map((id) => ["songId", id] as [string, string])]);
  }

  async renamePlaylist(id: string, name: string): Promise<void> {
    await this.request("updatePlaylist", [["playlistId", id], ["name", name]]);
  }

  async deletePlaylist(id: string): Promise<void> {
    await this.request("deletePlaylist", [["id", id]]);
  }

  async addPlaylistSong(playlistId: string, songId: string): Promise<void> {
    await this.request("updatePlaylist", [["playlistId", playlistId], ["songIdToAdd", songId]]);
  }

  async removePlaylistSong(playlistId: string, index: number): Promise<void> {
    await this.request("updatePlaylist", [["playlistId", playlistId], ["songIndexToRemove", String(index)]]);
  }
}

export async function fetchNavidromeCoverArt(
  settings: PlayerSettings,
  id: string,
  size: number,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  const client = await NavidromeClient.connect(settings);
  return client.getCoverArt(id, Math.max(32, Math.min(1200, Math.round(size))));
}

export async function getNavidromeLibrary(settings: PlayerSettings, force = false): Promise<NavidromeLibraryResult> {
  const key = cacheKey(settings);
  if (!force && libraryCache?.key === key && libraryCache.expiresAt > Date.now()) return libraryCache.value;
  if (!force && libraryFailure?.key === key && libraryFailure.expiresAt > Date.now()) throw libraryFailure.error;
  if (!force && libraryRequest?.key === key) return libraryRequest.promise;

  const requestEpoch = libraryEpoch;
  const promise = NavidromeClient.connect(settings)
    .then((client) => client.getLibrary())
    .then((library) => {
      if (requestEpoch === libraryEpoch) {
        libraryCache = { key, expiresAt: Date.now() + LIBRARY_CACHE_MS, value: library };
        libraryFailure = null;
      }
      return library;
    })
    .catch((error: unknown) => {
      const failure = error instanceof Error ? error : new Error("Navidrome request failed.");
      if (requestEpoch === libraryEpoch) libraryFailure = { key, expiresAt: Date.now() + LIBRARY_CACHE_MS, error: failure };
      throw failure;
    })
    .finally(() => {
      if (libraryRequest?.promise === promise) libraryRequest = null;
    });
  libraryRequest = { key, promise };
  return promise;
}

export function invalidateNavidromeLibrary(): void {
  libraryEpoch += 1;
  libraryCache = null;
  libraryFailure = null;
  libraryRequest = null;
}

async function refreshNavidromePlaylists(settings: PlayerSettings): Promise<void> {
  const key = cacheKey(settings);
  const cached = libraryCache;
  if (cached?.key !== key) {
    invalidateNavidromeLibrary();
    await getNavidromeLibrary(settings, true);
    return;
  }

  const playlists = await (await NavidromeClient.connect(settings)).getPlaylists();
  libraryEpoch += 1;
  libraryRequest = null;
  libraryFailure = null;
  libraryCache = {
    key,
    expiresAt: Date.now() + LIBRARY_CACHE_MS,
    value: {
      library: { ...cached.value.library, playlists },
      warnings: cached.value.warnings.filter((warning) => !warning.startsWith("Playlists:")),
    },
  };
}

export async function runNavidromeCommand(
  settings: PlayerSettings,
  command: PlayerCommand,
): Promise<PlayerData | undefined> {
  const client = await NavidromeClient.connect(settings);
  switch (command.type) {
    case "BrowseAlbums":
      return { albums: await client.getAlbumPage(command.offset, command.size) };
    case "LoadArtist":
      return { albums: await client.getAlbums(command.id) };
    case "LoadAlbum":
      return { songs: await client.getAlbumSongs(command.id) };
    case "LoadPlaylist":
      return { songs: await client.getPlaylistSongs(command.id) };
    case "Search":
      return { search: await client.search(command.query) };
    case "ToggleStar": {
      const starred = await client.getStarred();
      const nextState = !starred.some((track) => track.id === command.id);
      await client.setStar(command.id, nextState);
      invalidateNavidromeLibrary();
      return { starred: { id: command.id, starred: nextState } };
    }
    case "CreatePlaylist":
      await client.createPlaylist(command.name, command.songIds);
      invalidateNavidromeLibrary();
      return undefined;
    case "RenamePlaylist":
      await client.renamePlaylist(command.id, command.name);
      invalidateNavidromeLibrary();
      return undefined;
    case "DeletePlaylist":
      await client.deletePlaylist(command.id);
      invalidateNavidromeLibrary();
      return undefined;
    case "AddSongToPlaylist":
      await client.addPlaylistSong(command.playlistId, command.songId);
      invalidateNavidromeLibrary();
      return undefined;
    case "RemovePlaylistSong":
      await client.removePlaylistSong(command.playlistId, command.index);
      invalidateNavidromeLibrary();
      return undefined;
    case "RefreshPlaylists":
      await refreshNavidromePlaylists(settings);
      return undefined;
    case "RefreshArtists":
    case "RefreshStarred":
    case "RefreshRandom":
    case "RefreshRadio":
      invalidateNavidromeLibrary();
      await getNavidromeLibrary(settings, true);
      return undefined;
    case "ShuffleLibrary":
      return { songs: await client.getRandom() };
    default:
      return undefined;
  }
}
