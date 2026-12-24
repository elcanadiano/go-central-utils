import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { extractDtaNameArtist, parseDta } from "../lib/parseDta.js";
import { toSortTitle } from "../lib/toSortTitle.js";

type OutputFormat = "csv" | "tsv";

type SongEntry = {
  name: string;
  artist: string;
};

const SONGS_DTA_PATTERN = /^songs (\d+)\.dta$/;

function usage(): never {
  console.error(
    "Usage: pnpm export:songs-by-artist <songs_dir> <target_file> [--csv|--tsv] [--rb3-song-path <rb3_songs.dta>] [--sortTitle]",
  );
  process.exit(1);
}

function parseArgs(argv: string[]): {
  songsDir: string;
  targetFile: string;
  format: OutputFormat;
  rb3SongPath: string | undefined;
  sortTitle: boolean;
} {
  const csv = argv.includes("--csv");
  const tsv = argv.includes("--tsv");
  const sortTitle = argv.includes("--sortTitle");
  if (csv && tsv) {
    console.error("Pass only one of --csv or --tsv.");
    process.exit(1);
  }

  let rb3SongPath: string | undefined;
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--csv" || arg === "--tsv" || arg === "--sortTitle") {
      continue;
    }
    if (arg === "--rb3-song-path") {
      const value = argv[i + 1];
      if (value == null || value.startsWith("-")) {
        console.error("--rb3-song-path requires a file path.");
        process.exit(1);
      }
      rb3SongPath = value;
      i += 1;
      continue;
    }
    if (arg.startsWith("-")) {
      usage();
    }
    positional.push(arg);
  }

  if (positional.length !== 2) {
    usage();
  }

  return {
    songsDir: positional[0]!,
    targetFile: positional[1]!,
    format: tsv ? "tsv" : "csv",
    rb3SongPath,
    sortTitle,
  };
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: "accent" });
}

function delimiterFor(format: OutputFormat): string {
  return format === "tsv" ? "\t" : ",";
}

function escapeField(value: string, format: OutputFormat): string {
  const delimiter = delimiterFor(format);
  if (
    value.includes('"') ||
    value.includes("\n") ||
    value.includes("\r") ||
    value.includes(delimiter)
  ) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

async function listSongDtaFiles(songsDir: string): Promise<string[]> {
  const entries = await readdir(songsDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && SONGS_DTA_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => {
      const aNum = Number(SONGS_DTA_PATTERN.exec(a)?.[1]);
      const bNum = Number(SONGS_DTA_PATTERN.exec(b)?.[1]);
      return aNum - bNum;
    });
}

async function collectSongsFromFile(filePath: string): Promise<SongEntry[]> {
  const raw = await readFile(filePath, "utf8");
  return extractDtaNameArtist(parseDta(raw)).map((song) => ({
    name: song.name ?? "",
    artist: song.artist ?? "",
  }));
}

async function collectSongs(songsDir: string, files: string[]): Promise<SongEntry[]> {
  const songs: SongEntry[] = [];

  for (const fileName of files) {
    songs.push(...(await collectSongsFromFile(path.join(songsDir, fileName))));
  }

  return songs;
}

function mergeExactArtistTitles(songs: SongEntry[]): {
  songs: SongEntry[];
  collapsed: number;
} {
  const seen = new Set<string>();
  const merged: SongEntry[] = [];

  for (const song of songs) {
    const key = `${song.artist}\0${song.name}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(song);
  }

  return {
    songs: merged,
    collapsed: songs.length - merged.length,
  };
}

function applySortTitles(songs: SongEntry[]): SongEntry[] {
  return songs.map((song) => ({
    name: toSortTitle(song.name),
    artist: toSortTitle(song.artist),
  }));
}

function groupByArtist(songs: SongEntry[]): Array<[string, string[]]> {
  const groups = new Map<string, string[]>();

  for (const song of songs) {
    const titles = groups.get(song.artist);
    if (titles) {
      titles.push(song.name);
    } else {
      groups.set(song.artist, [song.name]);
    }
  }

  return [...groups.entries()]
    .sort(([artistA], [artistB]) => compareText(artistA, artistB))
    .map(([artist, titles]) => [artist, [...titles].sort(compareText)]);
}

function renderGroupedList(
  groups: Array<[string, string[]]>,
  format: OutputFormat,
): string {
  const delimiter = delimiterFor(format);
  const blocks = groups.map(([artist, titles]) => {
    const lines = [
      escapeField(artist, format),
      ...titles.map((title) => `${delimiter}${escapeField(title, format)}`),
    ];
    return lines.join("\n");
  });

  return `${blocks.join("\n\n")}\n`;
}

async function exportSongsByArtist(
  songsDir: string,
  targetFile: string,
  format: OutputFormat,
  rb3SongPath: string | undefined,
  sortTitle: boolean,
): Promise<void> {
  const absoluteSongsDir = path.resolve(songsDir);
  const absoluteTargetFile = path.resolve(targetFile);

  let songsDirStat;
  try {
    songsDirStat = await stat(absoluteSongsDir);
  } catch {
    console.error(`Songs directory does not exist: ${absoluteSongsDir}`);
    process.exit(1);
  }

  if (!songsDirStat.isDirectory()) {
    console.error(`Songs directory is not a directory: ${absoluteSongsDir}`);
    process.exit(1);
  }

  const files = await listSongDtaFiles(absoluteSongsDir);
  if (files.length === 0) {
    console.error(`No 'songs N.dta' files found in ${absoluteSongsDir}.`);
    process.exit(1);
  }

  const songs = await collectSongs(absoluteSongsDir, files);

  if (rb3SongPath != null) {
    const absoluteRb3SongPath = path.resolve(rb3SongPath);
    let rb3Stat;
    try {
      rb3Stat = await stat(absoluteRb3SongPath);
    } catch {
      console.error(`RB3 song file does not exist: ${absoluteRb3SongPath}`);
      process.exit(1);
    }
    if (!rb3Stat.isFile()) {
      console.error(`RB3 song path is not a file: ${absoluteRb3SongPath}`);
      process.exit(1);
    }
    songs.push(...(await collectSongsFromFile(absoluteRb3SongPath)));
  }

  const collectedCount = songs.length;
  const { songs: uniqueSongs, collapsed } = mergeExactArtistTitles(songs);
  const titledSongs = sortTitle ? applySortTitles(uniqueSongs) : uniqueSongs;
  const groups = groupByArtist(titledSongs);
  await writeFile(absoluteTargetFile, renderGroupedList(groups, format), "utf8");

  const sourceLabel =
    rb3SongPath == null
      ? `${files.length} file(s)`
      : `${files.length} file(s) plus ${path.resolve(rb3SongPath)}`;
  const collapsedLabel =
    collapsed === 0
      ? ""
      : ` Collapsed ${collapsed} duplicate artist/title row(s) from ${collectedCount} collected song(s).`;
  console.log(
    `Wrote ${titledSongs.length} song(s) from ${sourceLabel} ` +
      `across ${groups.length} artist(s) to ${absoluteTargetFile} (${format}).` +
      collapsedLabel,
  );
}

const { songsDir, targetFile, format, rb3SongPath, sortTitle } = parseArgs(
  process.argv.slice(2),
);
await exportSongsByArtist(songsDir, targetFile, format, rb3SongPath, sortTitle);
