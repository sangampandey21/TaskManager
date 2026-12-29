# TaskManager

A full-stack task management demo with a browser interface, Express REST API, bcrypt password hashing, JWT authentication and isolated per-account task CRUD. MongoDB persistence is optional; the app defaults to a local in-memory demo.

## Run locally

Requirements: Node.js 20.19+ (Node 24 recommended) and npm.

```sh
npm ci
npm start
```

Open http://127.0.0.1:5000. Create an account using a **sample** email and a password of at least 8 characters; add, edit, complete and delete tasks. Memory-mode data resets when the server stops.

## Optional MongoDB persistence

Copy `.env.example` to `.env`, set your own MongoDB connection URI and a random JWT secret of at least 32 characters, then restart. Keep this file local and never commit credentials. Production requires MongoDB and a secret. No remote database is bundled.

## Test

```sh
npm test
```

The API integration test uses isolated memory storage and checks registration, login, invalid input, CRUD and account isolation. MongoDB integration requires a separately configured instance. The app is a local portfolio demo, not a hardened public production service.

## API

| Method | Endpoint |
| --- | --- |
| GET | /api/health |
| POST | /api/user/register |
| POST | /api/user/login |
| GET, POST | /api/task |
| PATCH, DELETE | /api/task/:id |

Task endpoints require a Bearer token. The browser interface uses the API directly. This repository uses vanilla JavaScript for the UI; React is not included.
