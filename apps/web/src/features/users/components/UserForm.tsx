import { USER_ROLES, USER_STATUSES, type UserInput, userInputSchema } from '@app/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { OFFLINE_MESSAGE_ID } from '@/components/OfflineBanner.tsx';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import { isApiError } from '@/lib/api-client.ts';
import { ROLE_LABELS } from './RoleBadge.tsx';
import { STATUS_LABELS } from './StatusBadge.tsx';

const FIELD_NAMES = [
  'firstName',
  'lastName',
  'email',
  'role',
  'status',
] as const satisfies (keyof UserInput)[];

function isFieldName(name: string): name is (typeof FIELD_NAMES)[number] {
  return (FIELD_NAMES as readonly string[]).includes(name);
}

const EMPTY_USER: UserInput = { firstName: '', lastName: '', email: '', role: 'viewer', status: 'active' };

type UserFormProps = {
  defaultValues?: UserInput;
  submitLabel: string;
  /** Must throw (e.g. the ApiError from a mutation) when saving fails. */
  onSubmit: (values: UserInput) => Promise<unknown>;
  onCancel: () => void;
  canSubmit: boolean;
};

/**
 * Shared by the "new" and "edit" pages.
 * Validation runs twice with the SAME zod schema: here (instant feedback)
 * and on the server (the source of truth). Server errors that belong to a
 * field, like 409 "email already in use", are shown under that field.
 */
export function UserForm({
  defaultValues = EMPTY_USER,
  submitLabel,
  onSubmit,
  onCancel,
  canSubmit,
}: UserFormProps) {
  const form = useForm<UserInput>({
    resolver: zodResolver(userInputSchema),
    defaultValues,
    mode: 'onTouched',
  });
  const { errors, isSubmitting } = form.formState;

  async function handleValidSubmit(values: UserInput) {
    try {
      await onSubmit(values);
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fields).length > 0) {
        let focused = false;
        for (const [name, message] of Object.entries(error.fields)) {
          if (isFieldName(name)) {
            // shouldFocus moves the cursor to the first broken field.
            form.setError(name, { type: 'server', message }, { shouldFocus: !focused });
            focused = true;
          }
        }
        if (focused) return;
      }
      form.setError('root.server', {
        type: 'server',
        message: error instanceof Error ? error.message : 'Something went wrong. Please try again.',
      });
    }
  }

  return (
    <form onSubmit={form.handleSubmit(handleValidSubmit)} noValidate className="space-y-6">
      {errors.root?.server && (
        <Alert variant="destructive">
          <AlertTitle>Could not save the user</AlertTitle>
          <AlertDescription>{errors.root.server.message}</AlertDescription>
        </Alert>
      )}

      <FieldGroup className="grid gap-5 sm:grid-cols-2">
        <Field data-invalid={!!errors.firstName}>
          <FieldLabel htmlFor="firstName">First name</FieldLabel>
          <Input
            id="firstName"
            autoComplete="given-name"
            aria-invalid={!!errors.firstName}
            {...form.register('firstName')}
          />
          <FieldError errors={[errors.firstName]} />
        </Field>

        <Field data-invalid={!!errors.lastName}>
          <FieldLabel htmlFor="lastName">Last name</FieldLabel>
          <Input
            id="lastName"
            autoComplete="family-name"
            aria-invalid={!!errors.lastName}
            {...form.register('lastName')}
          />
          <FieldError errors={[errors.lastName]} />
        </Field>

        <Field data-invalid={!!errors.email} className="sm:col-span-2">
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            aria-invalid={!!errors.email}
            {...form.register('email')}
          />
          <FieldError errors={[errors.email]} />
        </Field>

        {/* Radix Select is not a native input, so it is wired with Controller. */}
        <Controller
          control={form.control}
          name="role"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="role">Role</FieldLabel>
              <Select name={field.name} value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  id="role"
                  className="w-full"
                  aria-invalid={fieldState.invalid}
                  onBlur={field.onBlur}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {USER_ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />

        <Controller
          control={form.control}
          name="status"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="status">Status</FieldLabel>
              <Select name={field.name} value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  id="status"
                  className="w-full"
                  aria-invalid={fieldState.invalid}
                  onBlur={field.onBlur}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {USER_STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>
                      {STATUS_LABELS[status]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
      </FieldGroup>

      <div className="flex flex-col-reverse gap-2 border-t pt-6 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={!canSubmit || isSubmitting}
          aria-describedby={canSubmit ? undefined : OFFLINE_MESSAGE_ID}
        >
          {isSubmitting ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}
