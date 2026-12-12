import { z } from "zod";

export const circleIdSchema = z.uuid();
export const inviteTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
