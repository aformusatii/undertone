import { describe, expect, it } from 'vitest';
import { userIdParamSchema, userInputSchema } from './user.schema.ts';

const validInput = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  role: 'admin',
  status: 'active',
};

describe('userInputSchema', () => {
  it('accepts a valid user', () => {
    expect(userInputSchema.parse(validInput)).toEqual(validInput);
  });

  it('trims names and normalises the email to lower case', () => {
    const result = userInputSchema.parse({
      ...validInput,
      firstName: '  Ada ',
      email: '  Ada@Example.COM ',
    });
    expect(result.firstName).toBe('Ada');
    expect(result.email).toBe('ada@example.com');
  });

  it('rejects empty names with a readable message', () => {
    const result = userInputSchema.safeParse({ ...validInput, firstName: '   ' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['firstName']);
    expect(result.error?.issues[0]?.message).toBe('First name is required');
  });

  it('rejects an invalid email', () => {
    const result = userInputSchema.safeParse({ ...validInput, email: 'not-an-email' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Enter a valid email address');
  });

  it('rejects unknown roles and statuses', () => {
    expect(userInputSchema.safeParse({ ...validInput, role: 'owner' }).success).toBe(false);
    expect(userInputSchema.safeParse({ ...validInput, status: 'banned' }).success).toBe(false);
  });
});

describe('userIdParamSchema', () => {
  it('coerces a numeric string', () => {
    expect(userIdParamSchema.parse({ id: '42' })).toEqual({ id: 42 });
  });

  it.each(['0', '-1', '1.5', 'abc'])('rejects %s', (id) => {
    expect(userIdParamSchema.safeParse({ id }).success).toBe(false);
  });
});
