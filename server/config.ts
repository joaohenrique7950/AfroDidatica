import dotenv from 'dotenv';

// Environment loading. This module must be evaluated before anything reads process.env:
// Express reads NODE_ENV when the app is created, and PORT is resolved once at load time.
// Server modules that depend on configuration import this module ahead of their own code.
dotenv.config();

export const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
