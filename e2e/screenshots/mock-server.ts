import { createServer, type Server } from 'node:http';
import { SCREENSHOTS_MOCK_PORT } from './paths.ts';

/**
 * Serves the two optional endpoints the app may call during a screenshot run:
 * the radio stream URLs (stations are seeded but never played) and a tiny
 * MusicBrainz answer. Nothing reaches the internet.
 */
export function startMockServer(): Promise<Server> {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', `http://127.0.0.1:${SCREENSHOTS_MOCK_PORT}`);
    response.setHeader('access-control-allow-origin', '*');

    if (url.pathname.startsWith('/stream/')) {
      response.writeHead(200, {
        'content-type': 'audio/mpeg',
        'icy-name': 'Undertone demo stream',
        'icy-metaint': '8192',
      });
      response.end();
      return;
    }

    if (url.pathname === '/ws/2/recording') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ recordings: [] }));
      return;
    }

    if (url.pathname === '/json/stations/search') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ data: [] }));
      return;
    }

    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('Not found');
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(SCREENSHOTS_MOCK_PORT, '127.0.0.1', () => resolve(server));
  });
}
