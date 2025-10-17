#!/bin/sh
set -e

echo "🔧 Synchronizing database schema..."
npx prisma db push --accept-data-loss

echo "🚀 Starting application..."
exec node dist/main
