import 'dotenv/config';

// Integration tests must never point at the developer's normal database.
if (process.env.DATABASE_URL_TEST) {
  process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
}
