// The web app: the API under /api and the screens (built frontend) from ./public.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { config } from './config.ts';
import { apiRouter } from './api/routes.ts';

export function createApp() {
  config();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  // Never let a cache in front of the app (for example the host's nginx) keep API answers:
  // they hold people's attendance data and must be fresh for every request.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Accel-Expires', '0'); // nginx in front of the app: do not keep this
    next();
  }, apiRouter());

  const publicDir = [path.resolve(process.cwd(), 'public'), path.resolve(process.cwd(), '../frontend/dist')].find((d) => fs.existsSync(path.join(d, 'index.html')));
  if (publicDir) {
    // The page itself must always be fresh (it names the current asset files); the assets have hashed names.
    const fresh = (res: express.Response) => res.setHeader('Cache-Control', 'no-cache');
    app.use(express.static(publicDir, { index: false, maxAge: '1h', setHeaders: (res, file) => { if (file.endsWith('.html')) fresh(res); } }));
    app.get(/.*/, (_req, res) => { fresh(res); res.sendFile(path.join(publicDir, 'index.html')); });
  } else {
    app.get('/', (_req, res) => res.type('text').send('Attendance Desk server is running, but the screens are not installed. Copy the built frontend into the "public" folder.'));
  }
  return app;
}

