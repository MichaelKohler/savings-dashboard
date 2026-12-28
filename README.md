# savings-dashboard

Simple savings dashboard.

![Screenshot - Balances](./screenshot-balances.png)

## Requirements

- **Node.js 24.0.0 or higher**
- **pnpm** (enabled via corepack: `corepack enable`)

## Development

- Copy the environment file and adjust it:

```sh
cp .env.example .env
```

- Initial setup:

  ```sh
  pnpm run setup
  ```

  This will:
  - Generate Prisma client
  - Apply all database migrations
  - Seed the database with sample data

- Validate the app has been set up properly (optional):

  ```sh
  pnpm run validate
  ```

- Start dev server:

  ```sh
  pnpm run dev
  ```

This starts your app in development mode, rebuilding assets on file changes.

The database seed script creates a new user with some data you can use to get started:

- Email: `rachel@remix.run`
- Password: `rachelrox`

### Passkeys

Passkeys need two environment variables describing where the app is served:

- `RP_ID`: the domain without scheme or port, e.g. `localhost` or `savings.example.com`
- `RP_ORIGIN`: the full origin as shown in the browser, e.g. `http://localhost:4321` or `https://savings.example.com`

If either is missing, only passkey operations fail. Browsers require HTTPS for passkeys everywhere except `localhost`. Changing `RP_ID` makes existing passkeys unusable.

Logged-in users add and remove passkeys on the `/passkeys` page. Both require the account password. Changing the password does not remove existing passkeys, so check them as well if the password was compromised.

Starting a passkey login is limited to 20 attempts per minute and client IP address. The limit is kept in memory per server process. Behind a reverse proxy, the client address is only taken from `X-Forwarded-For` for hosts listed in `security.allowedDomains` in `astro.config.mjs`.

### Database Migrations

This project uses Prisma Migrate for database schema management.

- Apply pending migrations: `pnpm run dev:migrate`
- Reset database (WARNING: deletes all data): `pnpm run dev:reset`
- Create a new migration after schema changes: `pnpm exec prisma migrate dev --name <migration_name>`

Migrations are automatically applied on production startup.

## Running with Docker

This project includes Docker support for both development and production environments.

### Development with Docker Compose

To run the PostgreSQL database in Docker for local development:

```sh
docker compose -f docker-compose.dev.yml up -d
```

This starts a PostgreSQL 18 container on port `5434`. Update your `.env` file with:

```
DATABASE_URL="postgresql://savings_dashboard:savings_dashboard_password@localhost:5434/savings_dashboard_dev"
```

Then run the application locally with `pnpm run dev` as usual.

To stop the database:

```sh
docker compose -f docker-compose.dev.yml down
```

### Production Docker Build

To build and run the application in production mode:

1. Build the Docker image:

   ```sh
   docker build -t savings-dashboard .
   ```

2. Run the container:

   ```sh
   docker run -p 3000:3000 \
     -e DATABASE_URL="your_database_url" \
     -e SESSION_SECRET="your_session_secret" \
     -e RP_ID="your_domain" \
     -e RP_ORIGIN="https://your_domain" \
     savings-dashboard
   ```

   Make sure to provide:
   - `DATABASE_URL`: Connection string to your PostgreSQL database
   - `SESSION_SECRET`: A secure random string (minimum 32 characters)
   - `RP_ID` and `RP_ORIGIN`: Only needed for [passkeys](#passkeys)

The application will be available at `http://localhost:3000`.

### E2E Testing with Docker

To run end-to-end tests with a containerized test database:

```sh
docker compose -f docker-compose.e2e.yml up -d
```

This starts a PostgreSQL test database on port `5433`. The E2E tests are configured to use this database.

## Testing

### Vitest

For lower level tests of utilities and individual components, we use `vitest`. We have DOM-specific assertion helpers via [`@testing-library/jest-dom`](https://testing-library.com/jest-dom).

### Type Checking

This project uses TypeScript. It's recommended to get TypeScript set up for your editor to get a really great in-editor experience with type checking and auto-complete. To run type checking across the whole project, run `pnpm run typecheck`.

### Linting

This project uses ESLint for linting. That is configured in `.eslintrc.js`.

### Formatting

We use [Prettier](https://prettier.io/) for auto-formatting in this project. It's recommended to install an editor plugin (like the [VSCode Prettier plugin](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)) to get auto-formatting on save. There's also a `pnpm run format` script you can run to format all files in the project.
