#!/bin/bash

# ByZen Bot Deployment Script
# This script handles the deployment process

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
APP_NAME="byzen-bot"
BACKUP_DIR="./backups"
LOG_DIR="./logs"

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}  ByZen Bot Deployment Script${NC}"
echo -e "${BLUE}========================================${NC}"

# Function to print colored output
print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
}

print_info() {
    echo -e "${BLUE}ℹ $1${NC}"
}

# Check if .env file exists
if [ ! -f .env ]; then
    print_error ".env file not found!"
    print_info "Please create .env file from .env.example"
    exit 1
fi

print_success ".env file found"

# Create necessary directories
print_info "Creating necessary directories..."
mkdir -p "$BACKUP_DIR"
mkdir -p "$LOG_DIR"
mkdir -p "./data"
mkdir -p "./public/uploads"
print_success "Directories created"

# Backup database before deployment
print_info "Creating database backup..."
if [ -f scripts/backup.sh ]; then
    chmod +x scripts/backup.sh
    bash scripts/backup.sh
    print_success "Database backup completed"
else
    print_warning "Backup script not found, skipping backup"
fi

# Install dependencies
print_info "Installing dependencies..."
npm ci --production
print_success "Dependencies installed"

# Run database migrations
print_info "Running database migrations..."
npm run migrate
print_success "Migrations completed"

# Seed database (optional)
if [ "$SEED_DATABASE" = "true" ]; then
    print_info "Seeding database..."
    npm run seed
    print_success "Database seeded"
fi

# Build frontend (if using Vite)
if [ -f vite.config.js ]; then
    print_info "Building frontend..."
    npm run build
    print_success "Frontend built"
fi

# Stop existing PM2 process if running
if command -v pm2 &> /dev/null; then
    print_info "Checking for existing PM2 process..."
    if pm2 list | grep -q "$APP_NAME"; then
        print_info "Stopping existing PM2 process..."
        pm2 stop "$APP_NAME" || true
        pm2 delete "$APP_NAME" || true
        print_success "Existing process stopped"
    fi
fi

# Start application with PM2
if command -v pm2 &> /dev/null; then
    print_info "Starting application with PM2..."
    pm2 start ecosystem.config.js --env production
    pm2 save
    print_success "Application started with PM2"
else
    print_warning "PM2 not found, starting with node directly..."
    print_info "To use PM2, install it: npm install -g pm2"
    node src/index.js &
fi

# Wait for application to start
print_info "Waiting for application to start..."
sleep 5

# Health check
print_info "Performing health check..."
HEALTH_CHECK_URL="http://localhost:3000/api/health"
MAX_RETRIES=10
RETRY_COUNT=0

while [ $RETRY_COUNT -lt $MAX_RETRIES ]; do
    if curl -s -f "$HEALTH_CHECK_URL" > /dev/null 2>&1; then
        print_success "Health check passed!"
        break
    else
        RETRY_COUNT=$((RETRY_COUNT + 1))
        print_warning "Health check failed, retrying ($RETRY_COUNT/$MAX_RETRIES)..."
        sleep 3
    fi
done

if [ $RETRY_COUNT -eq $MAX_RETRIES ]; then
    print_error "Health check failed after $MAX_RETRIES attempts"
    print_info "Check logs for more information"
    exit 1
fi

# Display PM2 status if available
if command -v pm2 &> /dev/null; then
    print_info "PM2 Status:"
    pm2 status
fi

echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  Deployment completed successfully!${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
print_info "Application is running on http://localhost:3000"
print_info "Check logs with: pm2 logs $APP_NAME"
print_info "Monitor with: pm2 monit"
