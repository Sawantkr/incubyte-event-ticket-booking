require('dotenv').config();
const { spawnSync } = require('node:child_process');

if (!process.env.DATABASE_URL_TEST) {
  throw new Error('DATABASE_URL_TEST is required. Configure a dedicated test database first.');
}

process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const result = spawnSync(command, ['prisma', 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: process.env,
  shell: process.platform === 'win32',
});

if (result.error) throw result.error;
process.exit(result.status ?? 1);
