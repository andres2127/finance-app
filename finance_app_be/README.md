# Finance App API

Backend API for a personal finance application.

## Technologies

* NestJS
* TypeScript
* PostgreSQL
* TypeORM
* JWT
* Docker
* Jest

## Installation

Clone the repository:

```bash
git clone https://github.com/andres2127/finance-app.git
cd finance-app
```

Start PostgreSQL:

```bash
docker compose up -d
```

Go to the backend:

```bash
cd finance_app_be
```

Install the dependencies:

```bash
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

Run the migrations:

```bash
npm run migration:run
```

Start the application:

```bash
npm run start:dev
```

The API runs at:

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
JWT_ACCESS_EXPIRES_IN=
```

The database information must match the values in `compose.yaml`.

## Endpoints

### Users

| Method | Endpoint    | Description             |
| ------ | ----------- | ----------------------- |
| POST   | `/users`    | Create a user           |
| GET    | `/users/me` | Get the current user    |
| PATCH  | `/users/me` | Update the current user |
| DELETE | `/users/me` | Delete the current user |

### Authentication

| Method | Endpoint      | Description                    |
| ------ | ------------- | ------------------------------ |
| POST   | `/auth/login` | Log in and get an access token |

### Accounts

| Method | Endpoint        | Description             |
| ------ | --------------- | ----------------------- |
| POST   | `/accounts`     | Create an account       |
| GET    | `/accounts`     | Get the user's accounts |
| GET    | `/accounts/:id` | Get an account          |
| PATCH  | `/accounts/:id` | Update an account       |
| DELETE | `/accounts/:id` | Archive an account      |

### Categories

| Method | Endpoint          | Description              |
| ------ | ----------------- | ------------------------ |
| POST   | `/categories`     | Create a category        |
| GET    | `/categories`     | Get available categories |
| GET    | `/categories/:id` | Get a category           |
| PATCH  | `/categories/:id` | Update a category        |
| DELETE | `/categories/:id` | Archive a category       |

Categories can be:

```text
income
expense
```

Example:

```json
{
  "name": "Pets",
  "type": "expense",
  "color": "#84A98C",
  "icon": "paw-print"
}
```

The application includes default categories. These categories cannot be edited or deleted by users.

Personal categories can only be accessed by the user who created them.

Default categories have a `code` that the frontend can use to show the name in English or Spanish.

## Authentication

Protected endpoints require an access token:

```text
Authorization: Bearer <access-token>
```

## Scripts

Start development mode:

```bash
npm run start:dev
```

Format the code:

```bash
npm run format
```

Run ESLint:

```bash
npm run lint
```

Build the project:

```bash
npm run build
```

Run the tests:

```bash
npm test
```

Show migrations:

```bash
npm run migration:show
```

Run migrations:

```bash
npm run migration:run
```

Revert the last migration:

```bash
npm run migration:revert
```

Generate a migration:

```bash
npm run migration:generate -- src/database/migrations/MigrationName
```

## Database

The project uses TypeORM migrations.

Schema synchronization is disabled:

```text
synchronize: false
```
