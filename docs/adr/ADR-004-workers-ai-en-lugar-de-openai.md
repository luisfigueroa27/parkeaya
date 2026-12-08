# ADR-004: Workers AI, AI Gateway y Vectorize para el asistente

**Estado:** aceptada · **Fecha:** 2026-12-07

## Contexto

El informe usaba OpenAI API. El requisito es que el chat también use Cloudflare.

## Decisión

Usar Workers AI con `@cf/zai-org/glm-4.7-flash` (tool calling, multilingüe) y respaldo `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, enrutado por AI Gateway. Las políticas se recuperan de Vectorize con embeddings `@cf/baai/bge-m3`. El backend ejecuta las herramientas con argumentos validados y nunca entrega SQL ni credenciales al modelo.

## Consecuencias

Costo y latencia bajos, registro de solicitudes en AI Gateway. Los modelos abiertos pueden equivocarse más que los comerciales; por eso las respuestas con precios o disponibilidad salen de datos del backend y, si la IA falla, se responde con una lista generada sin IA.
