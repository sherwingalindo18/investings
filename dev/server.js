#!/usr/bin/env node
/* ============================================================
 *  LOCAL DEV SERVER for the Paluwagan site
 *  ------------------------------------------------------------
 *  Serves paluwagan/Index.html exactly as-is, but injects the
 *  google.script.run mock (dev/mock-gas.js) so the page works in
 *  a normal browser without deploying to Google Apps Script.
 *
 *  Usage:   node dev/server.js          (defaults to port 8080)
 *           PORT=3000 node dev/server.js
 *
 *  Then open http://localhost:8080 and log in as admin/admin123.
 *  Edit paluwagan/Index.html and refresh — changes show instantly.
 *  When happy, copy Index.html back into your Apps Script project.
 * ============================================================ */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;
const ROOT = path.resolve(__dirname, '..');
const INDEX = path.join(ROOT, 'paluwagan', 'Index.html');
const MOCK = path.join(__dirname, 'mock-gas.js');

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];

  if (url === '/mock-gas.js') {
    return send(res, 200, 'application/javascript; charset=utf-8', fs.readFileSync(MOCK));
  }

  if (url === '/' || url === '/index.html' || url === '/Index.html') {
    let html;
    try {
      html = fs.readFileSync(INDEX, 'utf8');
    } catch (e) {
      return send(res, 500, 'text/plain', 'Cannot read paluwagan/Index.html: ' + e.message);
    }
    // Inject the mock so it runs before the page's own <script>.
    const inject = '<script src="/mock-gas.js"></script>\n</head>';
    html = html.includes('</head>')
      ? html.replace('</head>', inject)
      : '<script src="/mock-gas.js"></script>\n' + html;
    return send(res, 200, 'text/html; charset=utf-8', html);
  }

  send(res, 404, 'text/plain', 'Not found');
});

function send(res, code, type, body) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

server.listen(PORT, () => {
  console.log('Paluwagan dev server running:  http://localhost:' + PORT);
  console.log('Logins:  admin/admin123 · maria/maria123 · jose/jose123 · ana/ana123');
  console.log('Serving: ' + INDEX);
  console.log('Ctrl+C to stop.');
});
