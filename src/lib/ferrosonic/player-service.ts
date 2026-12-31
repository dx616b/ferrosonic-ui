import { getDemoPlayer } from "./demo-player";
import {
  fetchDaemonSnapshot,
  getConfiguredSocketPath,
  sendDaemonCommand,
  socketExists,
} from "./daemon-ipc";
import { fetchNavidromeCoverArt, getNavidromeLibrary, runNavidromeCommand } from "./navidrome-client";
import type { PlayerCommand, PlayerView } from "./types";

function preferDaemon(): boolean {
  if (process.env.FERROSONIC_FORCE_DEMO === "1") return false;
  if (process.env.FERROSONIC_FORCE_DAEMON === "1") return true;
  return socketExists();
}

function isNavidromeCommand(cmd: PlayerCommand): boolean {
  return [
    "BrowseAlbums",
    "LoadArtist",
    "LoadAlbum",
    "LoadPlaylist",
    "Search",
    "RefreshStarred",
    "RefreshRandom",
    "RefreshRadio",
    "RefreshArtists",
    "RefreshPlaylists",
    "ToggleStar",
    "CreatePlaylist",
    "RenamePlaylist",
    "DeletePlaylist",
    "RemovePlaylistSong",
    "AddSongToPlaylist",
    "ShuffleLibrary",
  ].includes(cmd.type);
}

function emptyLibrary() {
  return { artists: [], playlists: [], starred: [], random: [], radio: [], folders: [] };
}

async function withNavidromeLibrary(view: PlayerView): Promise<PlayerView> {
  try {
    const result = await getNavidromeLibrary(view.snapshot.settings);
    const message = result.warnings.length > 0
      ? `Some Navidrome lists failed to refresh (${result.warnings.join("; ")}).`
      : view.snapshot.message;
    return { ...view, snapshot: { ...view.snapshot, library: result.library, message } };
  } catch (err) {
    return {
      ...view,
      snapshot: {
        ...view.snapshot,
        library: emptyLibrary(),
        message: `Navidrome poll failed (${(err as Error).message}).`,
      },
    };
  }
}

export async function getPlayerSnapshot(): Promise<PlayerView> {
  if (!preferDaemon()) {
    return { snapshot: getDemoPlayer().snapshot() };
  }
  try {
    const snapshot = await fetchDaemonSnapshot();
    return withNavidromeLibrary({ snapshot });
  } catch (err) {
    const demo = getDemoPlayer().snapshot();
    return {
      snapshot: {
        ...demo,
        mode: "disconnected",
        socketPath: getConfiguredSocketPath(),
        message: `Could not reach ferrosonicd (${(err as Error).message}). Showing demo state.`,
      },
    };
  }
}

export async function getPlayerCoverArt(id: string, size: number) {
  const snapshot = await fetchDaemonSnapshot();
  return fetchNavidromeCoverArt(snapshot.settings, id, size);
}

export async function runPlayerCommand(cmd: PlayerCommand): Promise<PlayerView> {
  if (!preferDaemon()) {
    return getDemoPlayer().command(cmd);
  }
  try {
    if (!isNavidromeCommand(cmd)) return withNavidromeLibrary(await sendDaemonCommand(cmd));

    const snapshot = await fetchDaemonSnapshot();
    const data = await runNavidromeCommand(snapshot.settings, cmd);
    if (cmd.type === "ShuffleLibrary") {
      const songs = data?.songs ?? [];
      if (songs.length > 0) {
        await sendDaemonCommand({ type: "Enqueue", songs, mode: { kind: "replace", playFrom: 0 } });
      }
    }
    const current = cmd.type === "ShuffleLibrary" ? await fetchDaemonSnapshot() : snapshot;
    return withNavidromeLibrary({ snapshot: { ...current, message: null }, data });
  } catch (err) {
    const source = isNavidromeCommand(cmd) ? "Navidrome" : "Ferrosonic";
    try {
      const snapshot = await fetchDaemonSnapshot();
      return {
        snapshot: {
          ...snapshot,
          message: `${source} request failed (${(err as Error).message}).`,
        },
      };
    } catch {
      const demo = getDemoPlayer().snapshot();
      return {
        snapshot: {
          ...demo,
          mode: "disconnected",
          socketPath: getConfiguredSocketPath(),
          message: `${source} request failed (${(err as Error).message}). Showing demo state.`,
        },
      };
    }
  }
}
