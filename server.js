import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = __dirname;
const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || '0.0.0.0';

const app = Fastify({ logger: true });

/** Proxy mempool.space API so the browser avoids CORS (same-origin to this server). */
app.route({
  method: ['GET', 'HEAD'],
  url: '/api/mempool/*',
  handler: async (request, reply) => {
    const star = request.params['*'];
    if (star == null || star.includes('..')) {
      return reply.code(400).send('Bad path');
    }
    const u = new URL(request.url, 'http://local');
    const target = `https://mempool.space/api/${star}${u.search}`;
    const r = await fetch(target, { method: request.method });
    const buf = Buffer.from(await r.arrayBuffer());
    const ct = r.headers.get('content-type');
    if (ct) reply.header('content-type', ct);
    return reply.code(r.status).send(buf);
  },
});

await app.register(fastifyStatic, {
  root,
  decorateReply: false,
});

app.get('/', async (_req, reply) => reply.redirect(302, '/cursor.html'));

await app.listen({ port: PORT, host: HOST });
console.log(`Open http://localhost:${PORT}/cursor.html`);
