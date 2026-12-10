# Gather — Event Ticket Booking System

A full-stack single-page application for discovering events, booking tickets, and managing event inventory. Built for the Incubyte Software Craftsperson Apprentice assessment.

## Features

### Attendee experience
- Register and sign in with JWT authentication.
- Browse upcoming events and search by event name or category.
- View event date, time, venue, ticket price, and available seats.
- Book one or more tickets; sold-out and started events cannot be booked.
- View personal booking history and cancel eligible bookings.
- A cancellation is only allowed for the booking owner, before the event starts, and only once.

### Admin experience
- Admin-only event creation, editing, and deletion.
- Admin-only seat inventory additions.
- Unique event codes enforced by the database.

### Engineering
- PostgreSQL persistence through Prisma ORM.
- Atomic seat decrement during booking to protect inventory under concurrent requests.
- Booking total snapshots the ticket price at booking time.
- Domain rules are isolated from HTTP and database concerns.
- Jest test suite for business rules, API health, and PostgreSQL-backed booking and cancellation integration scenarios.

## Technology

| Area | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS |
| Backend | Node.js, TypeScript, Express |
| Database | PostgreSQL 16, Prisma ORM |
| Authentication | JWT, bcrypt |
| Validation | Zod |
| Tests | Jest, ts-jest, Supertest |

## Prerequisites

- Node.js 20 or later
- npm 10 or later
- Docker Desktop (recommended for running PostgreSQL), or a local PostgreSQL 16 instance

## Run locally

### 1. Install dependencies

From the repository root:

```bash
npm install
```

### 2. Start PostgreSQL

```bash
docker compose up -d postgres
```

Wait until the database health check reports healthy.

### 3. Configure backend environment

Copy `backend/.env.example` to `backend/.env` and set a long, unique `JWT_SECRET`. Set a unique admin password of at least 12 characters.

```bash
# macOS / Linux
cp backend/.env.example backend/.env

# Windows PowerShell
Copy-Item backend/.env.example backend/.env
```

The example database URLs are configured for the included Docker Compose databases. `DATABASE_URL` is the normal development database; `DATABASE_URL_TEST` is a separate database used only by destructive integration-test setup/cleanup. Never point `DATABASE_URL_TEST` at a database containing personal or production data. If you use another PostgreSQL instance, update both URLs accordingly.

### 4. Generate Prisma Client and migrate the database

```bash
npm run db:generate
npm run db:deploy
```

The repository includes a versioned initial migration. Use `npm run db:migrate` only when creating a new development migration after changing the Prisma schema.

### 5. Create the first admin account

Edit `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `backend/.env`, then run:

```bash
npm run db:seed
```

Public registration always creates a normal `USER`; it never accepts a role from the client. The seed script is the controlled way to create an administrator.

### 6. Start the backend

In terminal 1:

```bash
npm run dev:backend
```

The API runs at `http://localhost:4000`. Check `http://localhost:4000/api/health` for `{ "status": "ok" }`.

### 7. Configure and start the frontend

Copy `frontend/.env.example` to `frontend/.env` if the API is not running at the default URL. In terminal 2:

```bash
npm run dev:frontend
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`).

## API overview

All request and response bodies are JSON. Protected endpoints require `Authorization: Bearer <token>`.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Register an attendee |
| POST | `/api/auth/login` | Public | Sign in and receive JWT |
| GET | `/api/events` | Public | List upcoming events |
| GET | `/api/events/search` | Public | Search by name, venue, category, date range, and price range |
| POST | `/api/events` | Admin | Create event |
| PUT | `/api/events/:id` | Admin | Update event |
| DELETE | `/api/events/:id` | Admin | Delete event |
| POST | `/api/events/:id/book` | User | Book tickets; body: `{ "tickets": 2 }` |
| POST | `/api/events/:id/add-seats` | Admin | Add inventory; body: `{ "seats": 50 }` |
| GET | `/api/bookings/me` | User | List own bookings |
| POST | `/api/bookings/:id/cancel` | Booking owner | Cancel an eligible booking |

### Search query parameters

`name`, `venue`, `category`, `from`, `to`, `minPrice`, and `maxPrice` are supported. Example:

```text
GET /api/events/search?name=summer&category=Music&minPrice=200&maxPrice=1500
```

## Tests

Run the backend unit tests:

```bash
npm test
```

Run coverage:

```bash
npm run test:coverage
```

The API integration suite runs only when `DATABASE_URL_TEST` is configured. It clears and recreates rows in that dedicated test database before each test; it never intentionally uses `DATABASE_URL` when `DATABASE_URL_TEST` is absent. The included Docker Compose setup creates `event_booking_test` on the first database initialization. Apply the same Prisma migration to the test database before running the integration suite by temporarily setting `DATABASE_URL` to the value of `DATABASE_URL_TEST` and running `npm run db:deploy`.

The first TDD slice covers ticket quantity validation, seat availability, past-event booking prevention, booking total calculation, and cancellation eligibility. See [TEST_REPORT.md](./TEST_REPORT.md) for the current verified checkpoint. It must be regenerated from the final local run before submission; do not treat a smoke test as the complete Jest report.

## Git workflow

The commit history is intentionally organized around test-first development and small implementation steps. Continue to commit after each tested feature with a descriptive message. Add the required AI co-author trailer to every AI-assisted commit, following the assessment instructions.

## Screenshots

Add final screenshots of the attendee dashboard, booking flow, My Bookings page, and admin event management here before submission.

## My AI Usage

I used ChatGPT as an AI development assistant to clarify the assessment requirements, plan the architecture, draft test cases, review implementation decisions, and debug code. I reviewed and adapted suggestions, ran checks where the environment allowed, and remain responsible for understanding and validating the submitted implementation. The complete, unedited AI conversation exports for this assessment must be placed in the `prompts/` directory. See `prompts/README.md`; this placeholder is not a substitute for the required full conversation history.

## Assessment submission checklist

- [ ] Run backend and frontend locally from a clean install.
- [ ] Apply database migrations and verify persistent PostgreSQL data.
- [ ] Run the full Jest suite and save the actual test report.
- [ ] Test attendee and admin flows end to end.
- [ ] Add final screenshots to this README.
- [ ] Add the complete, unedited AI chat history to `prompts/`.
- [ ] Confirm all AI-assisted commits include the co-author trailer.
- [ ] Push this repository publicly or create and verify a Git bundle.
- [ ] Deployment is optional; a working local setup and clear instructions are required.
