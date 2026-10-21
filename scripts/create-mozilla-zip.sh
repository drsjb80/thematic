#!/bin/bash

# ⚠️  ⚠️  ⚠️  IMPORTANT: REMEMBER TO UPDATE VERSION IN BOTH FILES  ⚠️  ⚠️  ⚠️
# When bumping version:
#   1. Update package.json version
#   2. Update manifest.json version (REQUIRED FOR MOZILLA SUBMISSION)
# This script stops with an error if the two don't match.
# ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️  ⚠️

# Create a clean zip file for Mozilla AMO submission
# Excludes test artifacts, development files, and configuration

set -e

# Work from the project root (this script's parent directory), so it runs
# the same from anywhere and on any machine
PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_ROOT"

EXTENSION_NAME="thematic"
PACKAGE_VERSION="$(node -p "require('./package.json').version")"
MANIFEST_VERSION="$(node -p "require('./manifest.json').version")"

if [ "$PACKAGE_VERSION" != "$MANIFEST_VERSION" ]; then
  echo "✗ Version mismatch: package.json is $PACKAGE_VERSION, manifest.json is $MANIFEST_VERSION" >&2
  exit 1
fi

ZIP_FILE="${EXTENSION_NAME}-${PACKAGE_VERSION}.zip"

# Create temporary directory
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT

# Copy only the necessary files
echo "Packaging $EXTENSION_NAME $PACKAGE_VERSION for Mozilla submission..."

mkdir -p "$TEMP_DIR/$EXTENSION_NAME"

# Copy required files
cp manifest.json "$TEMP_DIR/$EXTENSION_NAME/"
cp -r src "$TEMP_DIR/$EXTENSION_NAME/"
cp -r icons "$TEMP_DIR/$EXTENSION_NAME/"
cp -r _locales "$TEMP_DIR/$EXTENSION_NAME/"

# Tests are for development only; keep them out of the published add-on
find "$TEMP_DIR/$EXTENSION_NAME/src" -name '*.test.js' -delete

# macOS Finder adds .DS_Store files to folders it has shown
find "$TEMP_DIR/$EXTENSION_NAME" -name '.DS_Store' -delete

# Create zip file (from inside extension directory to put files at root)
cd "$TEMP_DIR/$EXTENSION_NAME"
zip -r -q "$ZIP_FILE" .

# Move to project root (zip is now in TEMP_DIR/EXTENSION_NAME)
mv "$TEMP_DIR/$EXTENSION_NAME/$ZIP_FILE" "$PROJECT_ROOT/$ZIP_FILE"

echo "✓ Created: $ZIP_FILE"
echo "  Ready for Mozilla AMO submission"
