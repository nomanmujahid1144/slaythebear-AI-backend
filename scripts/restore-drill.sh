#!/usr/bin/env bash
#
# restore-drill.sh — Automated backup integrity verification and recovery drill.
# Matches cybersecurity skill 'validating-backup-integrity-for-recovery'.
#
# Steps:
#   1. Find the latest backup archive (.gz) in the backups folder
#   2. Verify its SHA-256 cryptographic signature
#   3. Restore it to an isolated drill database (slaythebear_drill)
#   4. Execute restore-drill-verify.ts to validate collection counts and ledger integrity
#
set -euo pipefail

PROJECT_DIR="/media/tims/Other/Slay The Bear"
cd "$PROJECT_DIR"

BACKUP_DIR="$PROJECT_DIR/backups"
DRILL_MONGO_URL="mongodb://127.0.0.1:27017/slaythebear_drill"

echo "=== STARTING RESTORE DRILL ==="

# 1. Locate latest backup
LATEST_BACKUP="$(find "$BACKUP_DIR" -name 'stb-mongo-*.gz' -type f | sort | tail -n 1)"

if [ -z "$LATEST_BACKUP" ]; then
  echo "FATAL: No backup file found in $BACKUP_DIR"
  exit 1
fi

echo "📦 Latest backup archive found: $(basename "$LATEST_BACKUP")"

# 2. Verify integrity of the archive itself
if [ ! -f "$LATEST_BACKUP.sha256" ]; then
  echo "FATAL: SHA-256 manifest missing for $LATEST_BACKUP"
  exit 1
fi

echo "🔍 Verifying archive SHA-256 integrity..."
# Use sha256sum to verify
(cd "$BACKUP_DIR" && sha256sum -c "$(basename "$LATEST_BACKUP").sha256") || {
  echo "FATAL: Cryptographic verification of archive failed. File may be corrupted or tampered."
  exit 1
}
echo "✅ Archive checksum matches."

# 3. Restore to isolated drill database
echo "🔄 Restoring to isolated test database: $DRILL_MONGO_URL..."
# Extract base connection URI (host/port) without database name, so mongorestore doesn't filter out source collections
RESTORE_URI="$(echo "$DRILL_MONGO_URL" | sed 's/\/[^/]*$//')"

if command -v mongorestore >/dev/null; then
  mongorestore --uri="$RESTORE_URI" --nsFrom="slaythebear.*" --nsTo="slaythebear_drill.*" --gzip --archive="$LATEST_BACKUP" --drop
elif docker ps --format '{{.Names}}' | grep -q 'stb_compliance_mongo'; then
  echo "[$(date -u)] Local mongorestore not found. Falling back to docker container stb_compliance_mongo."
  docker exec -i stb_compliance_mongo mongorestore --uri="$RESTORE_URI" --nsFrom="slaythebear.*" --nsTo="slaythebear_drill.*" --gzip --archive --drop < "$LATEST_BACKUP"
else
  echo "FATAL: mongorestore not installed and no running stb_compliance_mongo docker container found"
  exit 1
fi

echo "✅ Isolated database restored."

# 4. Verify data completeness and ledger chain
echo "🛡️  Running database and cryptographic ledger integrity checks..."
DRILL_MONGO_URL="$DRILL_MONGO_URL" npx ts-node scripts/restore-drill-verify.ts

echo "🎉 AUTOMATED RESTORE DRILL PASSED SUCCESSFULLY!"
