import type { EmailJob, Env } from '../env';

/** Consumidor de la cola de correos: envía con Cloudflare Email Service si está configurado. */
export async function consumeEmails(batch: MessageBatch<EmailJob>, env: Env) {
  for (const msg of batch.messages) {
    const job = msg.body;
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
