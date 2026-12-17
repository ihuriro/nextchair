# NEXTCHAIR • ITLAD701 | Rwanda Polytechnic – Kigali College

## Problem and objective
The project creator reports waiting more than two hours for a favorite barber after calling ahead. Other people arrived during the trip. A phone call described the line at that moment but did not hold a place. This is a first-person observation, not a Kigali-wide statistic.

Help customers keep their turn while travelling. Let professionals manage a single line for walk-ins and remote visitors, while protecting scheduled braiding appointments. Measure waiting minutes from arrival to service and compare with a baseline at the same shop. Also track abandoned visits and estimate errors.

## Step 1 • Local PostgreSQL
Ubuntu, local PostgreSQL 14+ on port 5432 with postgres OS administrator, Node 22 or 24 and npm. Choose one route. The database includes fictional test users with login disabled. No real personal data is needed.

### Automatic route
From the extracted nextchair directory run `bash setup.sh`. The script installs pg in backend, checks the default local cluster, creates a non-superuser and a fresh database, loads the four SQL files and tests Node. It asks for your Ubuntu sudo password when needed and a separate database password. Use a long random password with letters and numbers. The local backend/.env is private. Do not commit it or share screenshots of it. Existing database and .env files are preserved. See docs/ERD.svg for the diagram.

### Manual alternative
1. Run `sudo -u postgres createuser --pwprompt nextchair_app` and `sudo -u postgres createdb --owner=nextchair_app nextchair`. Skip any object already created. If there is an existing unrelated database or role, stop and use new names throughout.
2. In pgAdmin register a server with host 127.0.0.1, port 5432, maintenance database nextchair and username nextchair_app. Use your new database password. Open Query Tool on nextchair.
3. In order open and execute each file under database. Run 01_schema.sql only once on an empty database. 02_seed.sql loads demo rows. 03_verify.sql checks a fresh demo and rolls back temporary writes. Identity sequences may skip numbers after rollback. 04_demo.sql shows the price list and private queue. After automatic setup only run 04_demo.sql for the presentation.
4. From backend run `npm ci`, `cp .env.example .env` if missing, then `chmod 600 .env`. Edit .env and set PGPASSWORD inside quotes. Run `npm run db:check`. Expect six tables and three tickets.
5. If PostgreSQL is stopped, try `sudo systemctl start postgresql`. Check the port with `pg_lsclusters`. If btree_gist is missing install `sudo apt install postgresql-contrib`. If extension creation is denied ask the local administrator to run `sudo -u postgres psql -d nextchair -c 'CREATE EXTENSION IF NOT EXISTS btree_gist'`. After an SQL error issue ROLLBACK in pgAdmin and resume from the failed file. Never drop existing data to retry. Check `SELECT current_database(),current_user;` if tables are missing. A non-default port requires manual setup with that port.

## Database defense
- users stores identity. A professional has one user profile and belongs to one salon. A salon owner may operate multiple salons.
- professional_services resolves the many-to-many relationship between professionals and services. The pair determines the current duration and price in whole RWF. The visit copies the accepted quote so later price changes preserve history.
- visits represents remote tickets, walk-ins and appointments. A guest without an account can only be a walk-in. The composite foreign key rejects a service the professional does not offer.
- Each identity ticket stays fixed. queue_board derives how many active tickets precede it. The partial unique indexes stop a second active queue ticket for one account and two simultaneous services in one chair.
- The btree_gist extension lets PostgreSQL check the professional ID alongside a time range. The exclusion constraint rejects overlapping active appointments for that professional. A 09:00–09:30 visit can be followed by 09:30–10:00. Store instants with timestamptz and display in Africa/Kigali.
- In the data demo, Guest A is in the chair, Baraka joins remotely, then Guest B walks in. The verification transaction finishes A and checks that Baraka moves to the front. After rollback the original scene is ready again.

## Next steps and boundaries
This checkpoint contains SQL and a Node connection test. Express routes and React UI are pending. The app must authenticate users, reject null hashes, hash passwords before persistence and enforce role, ownership and allowed status transitions. Use a separate restricted runtime database login in production. Never expose guest names publicly.
- Serialize changes per professional in a transaction using SELECT ... FOR UPDATE on the professional. Verify availability and active offering. Copy quotes server-side. Lock the customer when checking conflicts across professionals. Use database conflicts for concurrent requests.
- Serve eligible queue tickets in order. Keep future appointments out of the walk-in line. Before starting a ticket, check if it fits before the next reserved window. Include appointment windows, delays and current progress in estimates. Update stale estimates or mark them uncertain. Confirm arrivals and apply an announced grace period before recording no-shows. The database alone does not implement these policies.
- Prioritize the backend. Task 1 (4) problem and requirements. Task 2 (7) ERD, tables, constraints and connection. Task 3 (12) Express CRUD, validation, errors, status codes and organization. Task 4 (7) login, role and ownership, hashing, parameter binding and secrets. Task 5 (5) document all endpoints with OpenAPI and examples. Test positive and negative cases. Task 7 (5) deploy database and API and verify a public HTTPS URL. Task 8 (10) present the problem, live demo and technical defense. No separately numbered Task 6. React with Tailwind is optional for this rubric.
- Rehearse 7 minutes. Spend 45 seconds on the personal story, 60 seconds on schema and connection, 3 minutes on live CRUD and queue changes, 75 seconds on security and errors, and 60 seconds on tests, deployment and questions.
