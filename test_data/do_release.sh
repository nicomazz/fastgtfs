#!/bin/sh -e

# We assume tests have already run
OUTPUT_FOLDER=gtfs_serialized
OUTPUT_GTFS_ZIP=${OUTPUT_FOLDER}.zip
PREVIOUS_RELEASE="old_dataset.zip"

if [ -n "$1" ]; then
  export GH_TOKEN="$1"
fi

zip_preprocessed_data() {
  zip -r "$OUTPUT_GTFS_ZIP" --junk-paths "$OUTPUT_FOLDER"
}

download_old_gtfs_data_release() {
  OLD_URL=$(curl -fsSL https://api.github.com/repos/nicomazz/Orari-Autobus-Actv/releases/latest |
    grep browser_download_url | grep gtfs | cut -d '"' -f 4 | head -n 1)
  curl -fsSL -o "$PREVIOUS_RELEASE" "$OLD_URL"
}

do_release() {
  THIS_TAG=$(date +%s%3N)
  gh release create "$THIS_TAG" "$OUTPUT_GTFS_ZIP" \
    --repo nicomazz/Orari-Autobus-Actv \
    --title "$THIS_TAG" \
    --notes "Automated ACTV & Alilaguna serialized GTFS dataset"
}

clean_files() {
  rm -f "$OUTPUT_GTFS_ZIP" "$PREVIOUS_RELEASE"
}

main() {
  zip_preprocessed_data
  download_old_gtfs_data_release

  if cmp -s "$OUTPUT_GTFS_ZIP" "$PREVIOUS_RELEASE"; then
    printf 'This release is the same as the previous one. Skipping upload.\n'
    clean_files
    exit 0
  fi

  do_release
  clean_files
}

main
