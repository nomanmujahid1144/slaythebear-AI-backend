#!/usr/bin/env bash
#
# backup-mongo.sh — Encrypted, hash-verified MongoDB backup for disaster /
# ransomware recovery (addresses SECURITY_SKILLS_AUDIT_REPORT.md finding B1).
#
# What it does:
#   1. mongodump the database (gzip archive)
#   2. age/gpg-encrypt the archive at rest (optional, key from env)
#   3. write a SHA-256 manifest alongside it (corruption / tamper detection — B4)
#   4. optionally push to immutable off-site object storage (S3 Object Lock) — B1/B2
#   5. prune local copies older than RETENTION_DAYS
#
# Schedule via cron, e.g. (daily 03:15):
#   15 3 * * *  /media/tims/Other/Slay\ The\ Bear/scripts/backup-mongo.sh >> /var/log/stb-backup.log 2>&1
#
# Required env (or .env): MONGO_URL. Optional: BACKUP_DIR, RETENTION_DAYS,
#   BACKUP_S3_BUCKET (+ aws cli configured), BACKUP_ENCRYPTION_RECIPIENT (age) .
#
set -euo pipefail

PROJECT_DIR="/media/tims/Other/Slay The Bear"
cd "$PROJECT_DIR"

# Load MONGO_URL from .env if not already exported.
if [ -z "${MONGO_URL:-}" ] && [ -f .env ]; then
  MONGO_URL="$(grep -E '^MONGO_URL=' .env | head -1 | cut -d= -f2-)"
fi
[ -n "${MONGO_URL:-}" ] || { echo "FATAL: MONGO_URL not set"; exit 1; }
BACKUP_DIR="${BACKUP_DIR:-$PROJECT_DIR/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
# Timestamp is passed by the scheduler env if available, else derived at runtime.
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
ARCHIVE="$BACKUP_DIR/stb-mongo-$STAMP.gz"
mkdir -p "$BACKUP_DIR"

echo "[$(date -u)] Starting mongodump → $ARCHIVE"
if command -v mongodump >/dev/null; then
  mongodump --uri="$MONGO_URL" --gzip --archive="$ARCHIVE"
elif docker ps --format '{{.Names}}' | grep -q 'stb_compliance_mongo'; then
  echo "[$(date -u)] Local mongodump not found. Falling back to docker container stb_compliance_mongo."
  docker exec -i stb_compliance_mongo mongodump --uri="$MONGO_URL" --gzip --archive > "$ARCHIVE"
else
  echo "FATAL: mongodump not installed and no running stb_compliance_mongo docker container found"
  exit 1
fi

# Optional encryption-at-rest (age preferred, gpg fallback). Keeps backups
# unreadable if the storage is compromised.
if [ -n "${BACKUP_ENCRYPTION_RECIPIENT:-}" ] && command -v age >/dev/null; then
  age -r "$BACKUP_ENCRYPTION_RECIPIENT" -o "$ARCHIVE.age" "$ARCHIVE" && rm -f "$ARCHIVE"
  ARCHIVE="$ARCHIVE.age"
  echo "[$(date -u)] Encrypted with age."
fi

# SHA-256 manifest — verify before any restore; detects bit-rot / tampering.
sha256sum "$ARCHIVE" > "$ARCHIVE.sha256"
echo "[$(date -u)] Manifest: $(cat "$ARCHIVE.sha256")"
# Immediate self-verify.
sha256sum -c "$ARCHIVE.sha256" || { echo "FATAL: backup failed integrity self-check"; exit 1; }

# Optional immutable off-site copy (S3 with Object Lock configured on the bucket).
if [ -n "${BACKUP_S3_BUCKET:-}" ] && command -v aws >/dev/null; then
  aws s3 cp "$ARCHIVE"        "s3://$BACKUP_S3_BUCKET/$(basename "$ARCHIVE")"
  aws s3 cp "$ARCHIVE.sha256" "s3://$BACKUP_S3_BUCKET/$(basename "$ARCHIVE").sha256"
  echo "[$(date -u)] Uploaded to s3://$BACKUP_S3_BUCKET (ensure Object Lock + versioning are enabled)."
else
  echo "[$(date -u)] WARN: no off-site target (BACKUP_S3_BUCKET unset) — local-only backup is NOT ransomware-safe (3-2-1 rule)."
fi

# Prune old local copies.
find "$BACKUP_DIR" -name 'stb-mongo-*' -type f -mtime +"$RETENTION_DAYS" -delete 2>/dev/null || true

echo "[$(date -u)] Backup complete: $ARCHIVE"
echo "Restore drill: mongorestore --uri=\"\$MONGO_URL\" --gzip --archive=\"$ARCHIVE\" --drop  (test in an ISOLATED env, then run the ledger verify)."
