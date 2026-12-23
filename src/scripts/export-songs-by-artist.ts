import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { extractDtaSongs, parseDta } from "../lib/parseDta.js";

type OutputFormat = "csv" | "tsv";

type SongEntry = {
  name: string;
  artist: string;
};

const SONGS_DTA_PATTERN = /^songs (\d+)\.dta$/;

function usage(): never {
  console.error(
    "Usage: pnpm export:songs-by-artist <songs_dir> <target_file> [--csv|--tsv]",
  );
  process.exit(1);
}

function parseArgs(argv: string[]): {
  songsDir: string;
  targetFile: string;
  format: OutputFormat;
} {
  const csv = argv.includes("--csv");
  const tsv = argv.includes("--tsv");
  if (csv && tsv) {
    console.error("Pass only one of --csv or --tsv.");
    process.exit(1);
  }

  const positional = argv.filter((arg) => !arg.startsWith("-"));
  const unknownFlags = argv.filter(
    (arg) => arg.startsWith("-") && arg !== "--csv" && arg !== "--tsv",
  );
  if (unknownFlags.length > 0 || positional.length !== 2) {
    usage();
  }

  return {
    songsDir: positional[0]!,
    targetFile: positional[1]!,
    format: tsv ? "tsv" : "csv",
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

async function collectSongs(songsDir: string, files: string[]): Promise<SongEntry[]> {
  const songs: SongEntry[] = [];

  for (const fileName of files) {
    const filePath = path.join(songsDir, fileName);
    const raw = await readFile(filePath, "utf8");
    const extracted = extractDtaSongs(parseDta(raw));

    for (const song of extracted) {
      songs.push({
        name: song.name ?? "",
        artist: song.artist ?? "",
      });
    }
  }

  return songs;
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
  const groups = groupByArtist(songs);
  await writeFile(absoluteTargetFile, renderGroupedList(groups, format), "utf8");

  console.log(
    `Wrote ${songs.length} song(s) from ${files.length} file(s) ` +
      `across ${groups.length} artist(s) to ${absoluteTargetFile} (${format}).`,
  );
}

const { songsDir, targetFile, format } = parseArgs(process.argv.slice(2));
await exportSongsByArtist(songsDir, targetFile, format);
