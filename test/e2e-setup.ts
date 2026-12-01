import { inject } from 'vitest';
import './setup.js';

// The app's config module reads process.env once, when
// src/config/config.module.ts is imported, so the address has to be in place
// before any spec imports the app.
const database = inject('database');
process.env.DB_HOST = database.host;
process.env.DB_PORT = String(database.port);
process.env.DB_NAME = database.name;
process.env.DB_USER = database.user;
process.env.DB_PASSWORD = database.password;
process.env.SHOPIFY_CLIENT_ID = 'test-client-id';
process.env.SHOPIFY_CALLBACK_URL =
  'https://api.example.test/installation/callback';
process.env.SHOPIFY_CLIENT_SECRET = 'test-client-secret';
process.env.COOKIE_SECRET = 'test-cookie-secret';
process.env.TOKEN_ENCRYPTION_KEY_ARN =
  'arn:aws:kms:eu-north-1:111122223333:key/0000aaaa-0000-0000-0000-000000000000';
