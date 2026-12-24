# Apprentice Tool Kit

A small falconry health app. Falconers track each bird's weight before feed, food weight, weight after feed, and other biometrics. The app draws a chart of weight change over the last N days. It also lets a sponsor watch an apprentice's birds, and lets any user share bird data with other people.

The app runs in Docker with MariaDB and a Flask web server. The browser does all number checks and math in JavaScript.

## Features

- **Accounts:** register and sign in with email and password.
- **Birds:** add birds with name, species, and band. Delete a bird and all its data.
- **Weighing records:** date, weight before feed, food weight, weight after feed, notes, and up to 20 other biometrics with units.
- **Chart:** pick a metric (weight before feed, after feed, food weight, or a biometric) and a number of days.
- **Stats:** gain/loss, totals, and averages for the bird.
- **Import:** load records from a CSV or XLSX file, with a preview and error messages for each row.
- **Export:** download the records as CSV, or download a ZIP archive with `bird.csv` and `bird-info.txt`.
- **Sponsors and apprentices:** a sponsor sends an invite link. The apprentice makes an account from that link. The sponsor can always view the apprentice's birds, read-only.
- **Sharing:** any user can send a share invite link to another person. The owner can cancel a pending invite or revoke access later. Viewers are read-only.
- **Delete:** clear all records of a bird, or delete and purge the bird.

## Requirements

- Docker with Docker Compose.

## Run the app

```bash
docker compose up -d --build
```

Open `http://127.0.0.1:8080`.

Check the app health:

```bash
curl http://127.0.0.1:8080/api/health
```

Stop the app:

```bash
docker compose down
```

Stop the app and delete the database volume:

```bash
docker compose down -v
```

## Configuration

The settings live in `docker-compose.yml` under the `falconry` service:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DB_HOST` | `db` | MariaDB host name in the Docker network |
| `DB_PORT` | `3306` | MariaDB port |
| `DB_USER` | `falconry` | Database user |
| `DB_PASSWORD` | `falconry` | Database password |
| `DB_NAME` | `falconry` | Database name |
| `SECRET_KEY` | `local-dev-secret-change-me` | Key that signs the session cookie |

For anything other than local use, set a strong `SECRET_KEY` in the environment or in a `.env` file:

```bash
SECRET_KEY=change-this-to-a-long-random-value docker compose up -d --build
```

The database runs in a Docker volume named `falconry-db`. Data stays after `docker compose down`.

## First steps

1. Open `http://127.0.0.1:8080`.
2. Click **Register** and make an account. New accounts get the role `falconer`.
3. Add a bird and enter weighing records.

There is no default account. The database starts empty.

An apprentice does not register on their own. A sponsor opens **Apprentices**, creates an invite link, and sends it to the apprentice. The apprentice opens the link and registers from there.

## Import format

The import screen explains the format. The file needs a header row:

```
date,weight_before_feed,food_weight,weight_after_feed,notes
```

- `date` uses `YYYY-MM-DD` form, or an Excel date serial number.
- Extra columns become biometrics. Put the unit in parentheses at the end of the name, for example `tarsus (mm)`.
- XLSX files are read fully in the browser. Only the first sheet is used. Old `.xls` files are not supported.
- Bad rows are skipped and listed with a reason. Valid rows load together.

## Export and archive

- **Export CSV** builds a CSV in the browser in the same format as the import.
- **Archive ZIP** is built by the server. It holds `bird.csv` with all records and `bird-info.txt` with bird details.

## Permissions

| Action | Owner | Sponsor of the owner | Person with a share | Viewer after revoke |
| --- | --- | --- | --- | --- |
| View birds and records | Yes | Yes | Yes | No |
| Export CSV and ZIP | Yes | Yes | Yes | No |
| Add, edit, delete, import, purge | Yes | No | No | No |

A sponsor cannot be removed by the apprentice. A share can be revoked by the owner at any time.

## Project layout

```
docker-compose.yml      MariaDB and app services
Dockerfile              Flask app image (gunicorn on port 8000)
requirements.txt        Flask, gunicorn, PyMySQL, cryptography
app/
  app.py                API routes, database schema, auth, permissions
  templates/index.html  Single page for sign in, birds, sharing, import
  static/app.js         UI, state, chart, client-side math, CSV/XLSX import
  static/style.css      Styles
```

## API summary

All API routes are under `/api`. Sign-in uses a signed session cookie.

- `GET /api/health`
- `GET /api/auth/me`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`
- `GET|POST /api/birds`, `DELETE /api/birds/<id>`
- `GET|POST /api/birds/<id>/weighings`, `DELETE /api/birds/<id>/weighings` (clear all records)
- `POST /api/birds/<id>/weighings/bulk` (import)
- `GET /api/birds/<id>/archive.zip`
- `DELETE /api/weighings/<id>`
- `GET /api/biometric-names`
- `GET /api/shared`
- `GET /api/sharing`, `POST /api/shares/invite`, `DELETE /api/shares/<id>`
- `POST /api/apprentice-invites`, `DELETE /api/invites/<id>`
- `GET /api/invites/<token>`, `POST /api/invites/<token>/accept`

## Database

Tables: `users`, `birds`, `weighings`, `biometrics`, `invites`, `shares`. The app creates them on start, so a new volume needs no manual setup. Weights use `DOUBLE` columns so the database does not round values.

To wipe all data but keep the tables:

```bash
docker exec falconry-db mariadb -ufalconry -pfalconry falconry -e "SET FOREIGN_KEY_CHECKS=0; TRUNCATE TABLE biometrics; TRUNCATE TABLE weighings; TRUNCATE TABLE birds; TRUNCATE TABLE shares; TRUNCATE TABLE invites; TRUNCATE TABLE users; SET FOREIGN_KEY_CHECKS=1;"
```

## Notes for local use

- The app is set up for local Docker. It serves plain HTTP on port 8080.
- The database passwords in `docker-compose.yml` are for local development only.
- There is no automated test suite in this repository.
