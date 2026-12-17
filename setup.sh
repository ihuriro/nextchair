#!/usr/bin/env bash
# Local Ubuntu bootstrap for a new development database.
set -euo pipefail
cd "$(dirname "$0")"
for tool in node npm sudo psql createdb createuser; do
 command -v "$tool" >/dev/null || { echo "Missing $tool"; exit 1; }
done
node -e "if (Number(process.versions.node.split('.')[0])<22) { console.error('Use Node 22 or 24');process.exit(1) }"
if [[ -e backend/.env ]]; then echo 'Existing backend/.env preserved. See README for manual setup.'; exit 1; fi
(cd backend && npm ci --no-audit --no-fund)
admin() { sudo -u postgres psql -X -p 5432 -d postgres -v ON_ERROR_STOP=1 -Atc "$1"; }
if [[ $(admin "SELECT count(*) FROM pg_database WHERE datname='nextchair'") != 0 ]]; then
 echo 'Database already exists. No changes made. See README.'; exit 1
fi
if [[ $(admin "SELECT count(*) FROM pg_available_extensions WHERE name='btree_gist'") != 1 ]]; then
 echo 'Install postgresql-contrib and retry.'; exit 1
fi
if [[ $(admin "SELECT count(*) FROM pg_roles WHERE rolname='nextchair_app'") == 0 ]]; then
 echo 'Choose a new database password for nextchair_app and repeat it.'
 sudo -u postgres createuser -p 5432 --no-superuser --no-createdb --no-createrole --pwprompt nextchair_app
else
 echo 'Existing role nextchair_app found. Use its current password.'
fi
read -rsp 'Enter the nextchair_app password again for the Node connection: ' PGPASSWORD
echo
export PGPASSWORD PGHOST=127.0.0.1 PGPORT=5432 PGUSER=nextchair_app PGDATABASE=nextchair
psql -X -d postgres -v ON_ERROR_STOP=1 -c 'SELECT current_user'
sudo -u postgres createdb -p 5432 --owner=nextchair_app nextchair
umask 077
node <<'JS'
const fs = require('node:fs');
const keys = ['PGHOST','PGPORT','PGDATABASE','PGUSER','PGPASSWORD'];
const password=process.env.PGPASSWORD;
const quote=['"', "'", '`'].find(q=>!password.includes(q));
if (!quote) throw Error('Use manual environment setup described in README');
fs.writeFileSync('backend/.env',keys.map(k=>k+'='+quote+process.env[k]+quote).join('\n')+'\n',{flag:'wx'});
JS
for sql in database/0*.sql; do
 psql -X -v ON_ERROR_STOP=1 -f "$sql"
done
unset PGPASSWORD PGHOST PGUSER PGPORT PGDATABASE
cd backend
npm run db:check
