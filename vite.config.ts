import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';

function netlifyFunctionsDevPlugin(): Plugin {
  return {
    name: 'netlify-functions-dev',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlPath = req.url?.split('?')[0] || '';
        if (!urlPath.startsWith('/.netlify/functions/')) {
          return next();
        }

        const fnName = urlPath.replace('/.netlify/functions/', '');
        const fnFile = path.resolve(process.cwd(), `netlify/functions/${fnName}.mjs`);

        if (!fs.existsSync(fnFile)) {
          return next();
        }

        try {
          // Load local .env into process.env (project .env takes precedence over stale OS env)
          if (fs.existsSync('.env')) {
            const envContent = fs.readFileSync('.env', 'utf-8');
            const lines = envContent.split(/\r?\n/);
            for (const line of lines) {
              const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)?\s*$/);
              if (m) {
                process.env[m[1]] = m[2]?.trim() || '';
              }
            }
          }

          // Import function module dynamically using Vite SSR loader
          const mod = await server.ssrLoadModule(fnFile);
          const handler = mod.default || mod.handler;

          // Collect request body
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(chunk);
          }
          const bodyBuffer = Buffer.concat(chunks);

          const fullUrl = `http://${req.headers.host || 'localhost:5173'}${req.url}`;
          const webReq = new Request(fullUrl, {
            method: req.method,
            headers: req.headers as any,
            body: ['GET', 'HEAD'].includes(req.method || '') ? undefined : bodyBuffer
          });

          const webRes: Response = await handler(webReq);

          res.statusCode = webRes.status;
          webRes.headers.forEach((val, key) => {
            res.setHeader(key, val);
          });

          const arrayBuffer = await webRes.arrayBuffer();
          res.end(Buffer.from(arrayBuffer));
        } catch (err: any) {
          console.error('[Vite Netlify Functions Dev Error]:', err);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err.message, fallback: true }));
        }
      });
    }
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), netlifyFunctionsDevPlugin()],
  server: {
    port: 5173,
    host: true
  }
});
