import { z } from 'zod';

// Roles and statuses are plain string unions (not TS enums) so the code stays
// compatible with Node's type stripping, which cannot transform `enum`.
export const USER_ROLES = ['admin', 'editor', 'viewer'] as const;
export const USER_STATUSES = ['active', 'inactive'] as const;

export const userRoleSchema = z.enum(USER_ROLES);
export const userStatusSchema = z.enum(USER_STATUSES);

export type UserRole = z.infer<typeof userRoleSchema>;
export type UserStatus = z.infer<typeof userStatusSchema>;

/**
 * What a client may send when creating or updating a user.
 * Used by the API (request validation) AND the web form (zodResolver),
 * so both sides always agree on the rules and the messages.
 */
export const userInputSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100, 'First name is too long'),
  lastName: z.string().trim().min(1, 'Last name is required').max(100, 'Last name is too long'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Email is required')
    .max(254, 'Email is too long')
    .pipe(z.email('Enter a valid email address')),
  role: userRoleSchema,
  status: userStatusSchema,
});

export type UserInput = z.infer<typeof userInputSchema>;

/** A user as returned by the API. Timestamps are ISO-8601 strings. */
export const userSchema = z.object({
  id: z.number().int().positive(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  role: userRoleSchema,
  status: userStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type User = z.infer<typeof userSchema>;

/** Route param `:id` — arrives as a string, must be a positive integer. */
export const userIdParamSchema = z.object({
  id: z.coerce.number<string>().int().positive(),
});
