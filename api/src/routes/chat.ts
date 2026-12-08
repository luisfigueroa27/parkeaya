import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { optionalAuth } from '../lib/auth';
import { clientIp, tooMany } from '../lib/http';
import { body } from '../lib/validate';
import { runAssistant } from '../domain/assistant';

// Asistente de IA con Workers AI (RF-091 a RF-094)
export const chat = new Hono<AppEnv>();

chat.post('/', optionalAuth, async (c) => {
  const b = await body(
    c,
    z.object({
      messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(1200) })).min(1).max(20),
      location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
    }),
  );
  const user = c.get('user') ?? null;
  if (c.env.RL_CHAT) {
    const { success } = await c.env.RL_CHAT.limit({ key: user?.id ?? clientIp(c) });
    if (!success) throw tooMany('Hiciste muchas preguntas seguidas. Espera un minuto.');
  }
  const result = await runAssistant(c.env, user, b.messages, b.location);
  return c.json(result);
});
