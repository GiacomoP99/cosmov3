# cosmo-be

TypeScript backend with JWT authentication, Knex, and PostgreSQL.

## Setup

1. Install dependencies:
   - `npm install`
2. Copy env file:
   - `cp .env.example .env`
3. Run DB migration:
   - `npm run migrate:latest`
4. Start development server:
   - `npm run dev`

## Environment

- `PORT`
- `JWT_SECRET`
- `DB_HOST`
- `DB_PORT`
- `DB_USER`
- `DB_PASSWORD`
- `DB_NAME`

## API

- `GET /health`
- `POST /api/auth/register` with `{ "email": "user@mail.com", "password": "secret123" }`
- `POST /api/auth/login` with `{ "email": "user@mail.com", "password": "secret123" }`
- `GET /api/auth/me` with `Authorization: Bearer <token>`
