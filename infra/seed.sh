#!/usr/bin/env sh
set -e
echo "Pushing Prisma schema and seeding demo community data..."
cd "$(dirname "$0")/../apps/api"
npx prisma db push
npm run seed
