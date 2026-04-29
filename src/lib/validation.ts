import { z } from "zod";

export const registerSchema = z.object({
  email: z.email(),
  password: z.string().min(8).max(72),
  name: z.string().trim().min(1).max(40).optional(),
  phone: z
    .string()
    .trim()
    .regex(/^0\d{9,10}$/, "010으로 시작하는 숫자 10~11자리를 입력하세요")
    .optional(),
});

export const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(8).max(72),
});

export const createWatcherSchema = z.object({
  ticketOptionId: z.string().trim().min(1),
});
