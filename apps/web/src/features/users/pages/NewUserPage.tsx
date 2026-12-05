import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { useOnlineStatus } from '@/lib/use-online-status.ts';
import { useCreateUser } from '../api/users.mutations.ts';
import { UserForm } from '../components/UserForm.tsx';
import { fullName } from '../format.ts';
import { UserFormPageLayout } from './UserFormPageLayout.tsx';

export function NewUserPage() {
  const navigate = useNavigate();
  const createUser = useCreateUser();
  const isOnline = useOnlineStatus();

  return (
    <UserFormPageLayout title="Add user" description="Create a new account. All fields are required.">
      <UserForm
        submitLabel="Create user"
        canSubmit={isOnline}
        onCancel={() => navigate({ to: '/users' })}
        onSubmit={async (values) => {
          // mutateAsync throws on error, which lets UserForm map the server's
          // field errors (e.g. 409 email taken) onto the inputs.
          const user = await createUser.mutateAsync(values);
          toast.success(`${fullName(user)} was added.`);
          // Default sort is "newest first", so the new user is at the top.
          await navigate({ to: '/users' });
        }}
      />
    </UserFormPageLayout>
  );
}
