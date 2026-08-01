#!/bin/bash

# ByZen Bot Database Backup Script
# This script creates automated backups of the database

# Configuration
BACKUP_DIR="./backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
RETENTION_DAYS=7

# Create backup directory if it doesn't exist
mkdir -p "$BACKUP_DIR"

# Database backup based on DB_CLIENT
if [ "$DB_CLIENT" = "pg" ]; then
    # PostgreSQL backup
    if [ -z "$DATABASE_URL" ]; then
        echo "Error: DATABASE_URL environment variable is not set"
        exit 1
    fi
    
    BACKUP_FILE="$BACKUP_DIR/byzen_pg_$TIMESTAMP.sql.gz"
    echo "Creating PostgreSQL backup: $BACKUP_FILE"
    
    pg_dump "$DATABASE_URL" | gzip > "$BACKUP_FILE"
    
    if [ $? -eq 0 ]; then
        echo "✓ PostgreSQL backup completed successfully"
        echo "  File: $BACKUP_FILE"
        echo "  Size: $(du -h "$BACKUP_FILE" | cut -f1)"
    else
        echo "✗ PostgreSQL backup failed"
        exit 1
    fi
    
elif [ "$DB_CLIENT" = "better-sqlite3" ] || [ "$DB_CLIENT" = "sqlite3" ]; then
    # SQLite backup
    SQLITE_FILE="${SQLITE_FILENAME:-./data/byzen.sqlite}"
    
    if [ ! -f "$SQLITE_FILE" ]; then
        echo "Error: SQLite file not found: $SQLITE_FILE"
        exit 1
    fi
    
    BACKUP_FILE="$BACKUP_DIR/byzen_sqlite_$TIMESTAMP.db.gz"
    echo "Creating SQLite backup: $BACKUP_FILE"
    
    # Use SQLite's backup command for consistent backup
    sqlite3 "$SQLITE_FILE" ".backup '$BACKUP_FILE.tmp'" && gzip "$BACKUP_FILE.tmp" && mv "$BACKUP_FILE.tmp.gz" "$BACKUP_FILE"
    
    if [ $? -eq 0 ]; then
        echo "✓ SQLite backup completed successfully"
        echo "  File: $BACKUP_FILE"
        echo "  Size: $(du -h "$BACKUP_FILE" | cut -f1)"
    else
        echo "✗ SQLite backup failed"
        exit 1
    fi
else
    echo "Error: Unsupported DB_CLIENT: $DB_CLIENT"
    exit 1
fi

# Optional: Upload to cloud storage (AWS S3, etc.)
# Uncomment and configure if needed
# if [ ! -z "$AWS_S3_BUCKET" ]; then
#     aws s3 cp "$BACKUP_FILE" "s3://$AWS_S3_BUCKET/backups/"
#     echo "✓ Backup uploaded to S3"
# fi

# Clean old backups (keep only last RETENTION_DAYS days)
echo "Cleaning backups older than $RETENTION_DAYS days..."
find "$BACKUP_DIR" -name "byzen_*.sql.gz" -type f -mtime +$RETENTION_DAYS -delete
find "$BACKUP_DIR" -name "byzen_*.db.gz" -type f -mtime +$RETENTION_DAYS -delete

echo "✓ Old backups cleaned up"

# Show backup summary
echo ""
echo "=== Backup Summary ==="
echo "Total backups: $(find "$BACKUP_DIR" -name "byzen_*" -type f | wc -l)"
echo "Total size: $(du -sh "$BACKUP_DIR" | cut -f1)"
echo "Latest backup: $(ls -t "$BACKUP_DIR" | head -1)"
