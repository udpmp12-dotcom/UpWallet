import { z } from "zod";

export const cardIdInput = z.uuid();
/** La genera el cliente (scanner) por intento; permite reintentar sin duplicar. */
export const idempotencyKeyInput = z.uuid();
export const qrPayloadInput = z.string().min(1).max(300);
