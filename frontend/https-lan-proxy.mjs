import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const keyPath = path.resolve(__dirname, '.cert/key.pem');
const certPath = path.resolve(__dirname, '.cert/cert.pem');
const LISTEN_PORT = 5174;
const TARGET_PORT = 5173;

const server = https.createServer(
  {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
  },
  (req, res) => {
    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: TARGET_PORT,
        path: req.url,
        method: req.method,
        headers: {
          ...req.headers,
          host: `127.0.0.1:${TARGET_PORT}`,
        },
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
        proxyRes.pipe(res, { end: true });
      }
    );

    proxyReq.on('error', (err) => {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
      }
      res.end(`Proxy error: ${err.message}`);
    });

    req.pipe(proxyReq, { end: true });
  }
);

server.listen(LISTEN_PORT, '0.0.0.0', () => {
  console.log(`HTTPS LAN proxy listening on https://0.0.0.0:${LISTEN_PORT} -> http://127.0.0.1:${TARGET_PORT}`);
});
