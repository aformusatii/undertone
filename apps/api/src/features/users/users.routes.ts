import { type UserInput, userIdParamSchema, userInputSchema, usersListQuerySchema } from '@app/shared';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { emailTaken, isUniqueConstraintError, userNotFound } from '../../lib/errors.ts';
import { validate } from '../../lib/validation.ts';
import * as repo from './users.repository.ts';

/**
 * Throws 409 EMAIL_TAKEN if another user already has this email.
 * `exceptId` lets a user keep their own email when updating.
 */
function assertEmailAvailable(db: Db, email: string, exceptId?: number): void {
  const existing = repo.findUserByEmail(db, email);
  if (existing && existing.id !== exceptId) {
    throw emailTaken();
  }
}

/**
 * Runs a write and converts a UNIQUE violation into 409. The check in
 * `assertEmailAvailable` gives the nice error in the normal case; this catches
 * the rare race where two requests pass that check at the same moment.
 */
function withUniqueEmail<T>(write: () => T): T {
  try {
    return write();
  } catch (error) {
    if (isUniqueConstraintError(error)) throw emailTaken();
    throw error;
  }
}

export function createUsersRoutes(db: Db) {
  return new Hono()
    .get('/', validate('query', usersListQuerySchema), (c) => {
      const query = c.req.valid('query');
      return c.json(repo.listUsers(db, query));
    })

    .get('/:id', validate('param', userIdParamSchema), (c) => {
      const { id } = c.req.valid('param');
      const user = repo.findUserById(db, id);
      if (!user) throw userNotFound(id);
      return c.json(user);
    })

    .post('/', validate('json', userInputSchema), (c) => {
      const input: UserInput = c.req.valid('json');
      assertEmailAvailable(db, input.email);
      const user = withUniqueEmail(() => repo.insertUser(db, input));
      c.header('Location', `/api/users/${user.id}`);
      return c.json(user, 201);
    })

    .put('/:id', validate('param', userIdParamSchema), validate('json', userInputSchema), (c) => {
      const { id } = c.req.valid('param');
      const input: UserInput = c.req.valid('json');
      if (!repo.findUserById(db, id)) throw userNotFound(id);
      assertEmailAvailable(db, input.email, id);
      const user = withUniqueEmail(() => repo.updateUser(db, id, input));
      if (!user) throw userNotFound(id);
      return c.json(user);
    })

    .delete('/:id', validate('param', userIdParamSchema), (c) => {
      const { id } = c.req.valid('param');
      if (!repo.deleteUser(db, id)) throw userNotFound(id);
      return c.body(null, 204);
    });
}
