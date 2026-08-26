# Finance App API

REST API for personal finance management built with NestJS, TypeORM, and PostgreSQL.

## Stack

- NestJS
- TypeScript
- PostgreSQL
- TypeORM
- JWT / Passport
- Docker
- Decimal.js

## Getting Started

### Requirements

- Node.js LTS
- npm
- Docker
- Git

### Installation

Clone the repository:

```bash
git clone <repository-url>
cd "Finance App"
```

Start PostgreSQL:

```bash
docker compose up -d
```

Install the backend dependencies:

```bash
cd finance_app_be
npm install
```

Create the environment file:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Update `.env` with your local database credentials and JWT secret.

Run the database migrations:

```bash
npm run migration:run
```

Start the development server:

```bash
npm run start:dev
```

The API will be available at:

```text
http://localhost:3000
```

## Environment Variables

```env
PORT=3000

DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=
DB_DATABASE=finance_app

JWT_SECRET=
```

The database values must match the PostgreSQL configuration in `compose.yaml`.

## API

### Users

| Method | Endpoint | Description |
|---|---|---|
| POST | `/users` | Register a user |
| GET | `/users/me` | Get the authenticated user |
| PATCH | `/users/me` | Update the authenticated user |
| DELETE | `/users/me` | Soft-delete the authenticated user |

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/login` | Authenticate and obtain an access token |

### Accounts

| Method | Endpoint | Description |
|---|---|---|
| POST | `/accounts` | Create an account |
| GET | `/accounts` | List the authenticated user's accounts |
| GET | `/accounts/:id` | Get an account |
| PATCH | `/accounts/:id` | Update an account |
| DELETE | `/accounts/:id` | Archive an account |

Protected endpoints require a Bearer token:

```text
Authorization: Bearer <access-token>
```

## Available Scripts

```bash
npm run start:dev
npm run build
npm run lint
npm run format
npm test
npm run migration:show
npm run migration:run
npm run migration:revert
```

Generate a migration after changing an entity:

```bash
npm run migration:generate -- src/database/migrations/MigrationName
```

## Database

The project uses TypeORM migrations with schema synchronization disabled:

```text
synchronize: false
```

Run pending migrations before starting the application.