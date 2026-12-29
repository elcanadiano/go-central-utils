#!/usr/bin/env bash
# Collect songs.dta files from Rock Band 1 and Rock Band 3 USRDIR pack
# folders under an RPCS3 dev_hdd0 directory into numbered copies in the
# target directory (songs 1.dta, songs 2.dta, ...).
#
# Usage: scripts/bash/copy-songs-dta.sh <dev_hdd0> <target-dir>
set -euo pipefail

usage() {
  echo "Usage: $0 <dev_hdd0> <target-dir>" >&2
  exit 1
}

[[ $# -eq 2 ]] || usage

dev_hdd0=$1
target_dir=$2

if [[ ! -d "$dev_hdd0" ]]; then
  echo "dev_hdd0 directory does not exist: $dev_hdd0" >&2
  exit 1
fi

if [[ ! -d "$target_dir" ]]; then
  echo "Target directory does not exist: $target_dir" >&2
  exit 1
fi

dev_hdd0=$(cd -- "$dev_hdd0" && pwd)
target_dir=$(cd -- "$target_dir" && pwd)

game_ids=(BLUS30050 BLUS30463)
usrdirs=()
for game_id in "${game_ids[@]}"; do
  usrdir=$dev_hdd0/game/$game_id/USRDIR
  if [[ -d "$usrdir" ]]; then
    usrdirs+=("$usrdir")
    echo "Found USRDIR: $usrdir"
  else
    echo "USRDIR not found, skipping: $usrdir"
  fi
done

if ((${#usrdirs[@]} == 0)); then
  echo "No Rock Band USRDIR found under $dev_hdd0/game (looked for BLUS30050 and BLUS30463)." >&2
  exit 1
fi

existing=()
shopt -s nullglob
for file in "$target_dir"/songs\ *.dta; do
  [[ -f "$file" ]] || continue
  base=$(basename -- "$file")
  if [[ "$base" =~ ^songs\ [0-9]+\.dta$ ]]; then
    existing+=("$file")
  fi
done
shopt -u nullglob

if ((${#existing[@]} > 0)); then
  echo "The following files in the target directory will be deleted:"
  printf '  %s\n' "${existing[@]##*/}"
  echo
  read -r -p "Delete these files and continue? [y/N] " answer
  if [[ ! $answer =~ ^[Yy]([Ee][Ss])?$ ]]; then
    echo "Aborted."
    exit 1
  fi
  rm -f -- "${existing[@]}"
  echo "Deleted ${#existing[@]} file(s)."
else
  echo "No existing 'songs N.dta' files in the target directory."
fi

count=0
copied=0
skipped=0

for usrdir in "${usrdirs[@]}"; do
  game_id=$(basename -- "$(dirname -- "$usrdir")")
  while IFS= read -r -d '' dir; do
    songs_dir=$dir/songs
    songs_dta=$songs_dir/songs.dta
    pack_name=$(basename -- "$dir")

    if [[ ! -d "$songs_dir" ]]; then
      skipped=$((skipped + 1))
      continue
    fi

    if [[ ! -f "$songs_dta" ]]; then
      echo "Skipping $game_id/$pack_name: songs/ exists but songs.dta is missing."
      skipped=$((skipped + 1))
      continue
    fi

    count=$((count + 1))
    dest=$target_dir/songs\ $count.dta
    cp -- "$songs_dta" "$dest"
    echo "Copied $game_id/$pack_name/songs/songs.dta -> songs $count.dta"
    copied=$((copied + 1))
  done < <(find "$usrdir" -mindepth 1 -maxdepth 1 -type d -print0 | LC_ALL=C sort -z)
done

echo
echo "Done. Copied $copied file(s), skipped $skipped directories."
