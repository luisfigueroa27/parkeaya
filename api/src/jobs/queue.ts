import type { EmailJob, Env, QueueJob } from '../env';
import { deliverPush } from '../domain/push';

/**
 * Consumidor de la cola de avisos: correos (Cloudflare Email Service) y notificaciones push (Expo).
 * Si un envío falla, solo ese mensaje se reintenta.
 */
export async function consumeQueue(batch: MessageBatch<QueueJob>, env: Env) {
  for (const msg of batch.messages) {
    if (msg.body.type === 'push') {
      try {
        await deliverPush(env, msg.body);
        msg.ack();
      } catch (err) {
        console.error('Fallo al enviar el aviso push; se reintentará', err);
        msg.retry({ delaySeconds: 30 });
      }
      continue;
    }
    const job = msg.body as EmailJob;
    try {
      if (env.EMAIL) {
        await env.EMAIL.send({ to: job.to, from: env.EMAIL_FROM, subject: job.subject, html: job.html, text: job.text });
      } else {
        // Sin binding de correo (desarrollo o plan gratuito): se registra en los logs del Worker
        console.log(`[correo simulado] para=${job.to} asunto="${job.subject}"\n${job.text}`);
      }
      msg.ack();
    } catch (err) {
      console.error('Fallo al enviar correo; se reintentará', err);
      msg.retry({ delaySeconds: 30 });
    }
  }
}
