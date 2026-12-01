import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleCriticRequest, MAX_BODY_BYTES, type CriticEnv } from './critic-handler';

/** Connect-style adapter used by the Vite dev and preview servers. */
export function criticMiddleware(env: CriticEnv) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size <= MAX_BODY_BYTES + 1) chunks.push(c);
    });
    req.on('end', () => {
      void handleCriticRequest(
        {
          method: req.method ?? 'GET',
          path: req.url ?? '/',
          body: Buffer.concat(chunks).toString('utf8'),
          clientKey: req.socket.remoteAddress ?? 'local',
        },
        { ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY, FELTFORM_CRITIC_MODEL: env.FELTFORM_CRITIC_MODEL },
      ).then((out) => {
        res.statusCode = out.status;
        res.setHeader('content-type', 'application/json');
        res.setHeader('cache-control', 'no-store');
        res.end(JSON.stringify(out.json));
      });
    });
  };
}
