# GoCentralUtils

This repository is a companion repository for
[GoCentralScores](https://github.com/elcanadiano/go-central-scores). It aims to set up any
necessary changes to the database for GoCentralScores or aims to house other necessary scripts.

GoCentralScores and GoCentralUtils uses a PostgreSQL database with a `songs` table in order to have
a record of song information, as [GoCentral](https://github.com/ihatecompvir/GoCentral) and
traditionally, Rock Band servers do not store song information.

## Setup

```bash
pnpm install
cp .env.example .env
```

Edit `.env` with your database credentials and (for API imports) the GoCentral API base URL.

### Database config

Use either discrete `PG*` vars **or** a single `DATABASE_URL`. If `DATABASE_URL` is set, it takes
precedence.

**Local Postgres:**

```env
PGHOST=localhost
PGPORT=5432
PGUSER=user
PGPASSWORD=password
PGDATABASE=gocentral
```

**Neon / hosted Postgres:**

```env
DATABASE_URL=postgresql://user:password@ep-xxx.us-east-1.aws.neon.tech/neondb?sslmode=require
```

You can leave the `PG*` block commented out when using a URL.

Also set the API base (no trailing slash) if you use the API importer:

```env
GOCENTRAL_API_BASE_URL=http://localhost:9103
```



## Database

Apply pending SQL migrations from `src/db/migrations/`:

```bash
pnpm db:migrate
```

List applied vs pending migrations:

```bash
pnpm db:status
```

The main table is `songs`:


| Column               | Notes                  |
| -------------------- | ---------------------- |
| `song_id_number`     | Primary key (`BIGINT`) |
| `song_id`            | Optional slug (not unique) |
| `album` / `album2`   | Display + sort title   |
| `artist` / `artist2` | Display + sort title   |
| `genre`              | Genre string           |
| `name` / `name2`     | Display + sort title   |


There is an index on `name2`. The `name2`, `artist2`, and `album2` fields append articles to the end
(where applicable), whereas `name`, `artist`, and `album` do not. For example, consider the song,
"The Middle" by "Jimmy Eat World" from the "Bleed American" album. In this example, `artist2` and
`album2` are identical, but while the `name` is "The Middle", the `name2` is "Middle, The."

## Import Scripts

These are the import scripts which actually adds songs into the PostgreSQL database. By default,
imports **upsert** on `song_id_number` (update existing rows). Pass `-dn` / `--do-nothing` to insert
only when the row does not already exist.

### `import:songs-json`

```bash
pnpm import:songs-json path/to/songs.json
pnpm import:songs-json path/to/songs.json --do-nothing
```

This imports songs from a specific JSON file, which is the same format as the JSON used in
[rb4.app](https://rb4.app).

### `import:songs-dta`

```bash
pnpm import:songs-dta path/to/song_map.dta
pnpm import:songs-dta path/to/song_map.dta -dn
```

Parses a Rock Band-style DTA song map, maps genres, and derives `name2` / `artist2` / `album2` sort
titles. Upserts only on `song_id_number`; the same `song_id` slug may exist on multiple rows.

Those with large song counts can build a master `.dta` file using
[Arson](https://github.com/hmxmilohax/arson) for use of importing using this script.

### `import:songs-api`

```bash
pnpm import:songs-api --do-nothing
pnpm import:songs-api --yes
```

Fetches song IDs from `GET {GOCENTRAL_API_BASE_URL}/song_list` and inserts rows with only
`song_id_number` set (other columns `null`). Prefer `--do-nothing`; upsert mode can clear metadata
on existing rows and prompts for confirmation unless you pass `-y` / `--yes`.

GoCentralScores supports searching on a song ID. As a result, this is an option just to add songs
without metadata.

## Export Scripts

### `export:songs-by-artist`

```bash
pnpm export:songs-by-artist path/to/song_merge path/to/songs-by-artist.csv
pnpm export:songs-by-artist path/to/song_merge path/to/songs-by-artist.csv --csv
pnpm export:songs-by-artist path/to/song_merge path/to/songs-by-artist.tsv --tsv
pnpm export:songs-by-artist path/to/song_merge path/to/songs-by-artist.csv --rb3-song-path path/to/rb3_songs.dta
pnpm export:songs-by-artist path/to/song_merge path/to/songs-by-artist.csv --sortTitle
```

Reads the numbered `songs N.dta` files in a `song_merge` directory, groups every song by artist,
and writes a CSV or TSV list. This expects the files already copied and formatted to UTF-8, as
described in [dta_format.md](./dta_format.md). Songs without a `song_id` are still included,
because this export only needs names and artists. Exact duplicate artist and song-title rows are
merged, so each title appears once per artist. Versioned titles such as `(2x Bass Pedal)` and
`(RB3 version)` stay separate from the base title. `--csv` is the default; pass `--tsv` for
tab-separated output. `--csv` and `--tsv` cannot be used together.

Pass `--rb3-song-path` to also include Rock Band 3 on-disc songs from `rb3_songs.dta`, usually
`generator/song_updates/rb3_songs.dta`.

Pass `--sortTitle` to rewrite artist and song titles with the same leading-article rule used for
`artist2` and `name2`. For example, `The Beatles` becomes `Beatles, The`, and the rewritten names
are used for grouping and sorting.

CSV output looks like:

```
ARTIST_NAME
,SONG_1
,SONG_2

ARTIST_NAME2
,SONG_1
,SONG_2
```

## Creating a DTA file for import

The [dta_format.md](./dta_format.md) file provides a guide which allows you to grab all the
`song.dta` files from your `USRDIR` directories for both Rock Band 1 (`BLUS30050`) and Rock Band 3
(`BLUS30463`) in RPCS3 and automates some of the `arson-fmt` setup in order to make the file
transfer easier.
