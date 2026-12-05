import { userIdParamSchema } from '@app/shared';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { isApiError } from '@/lib/api-client.ts';
import { useOnlineStatus } from '@/lib/use-online-status.ts';
import { useUpdateUser } from '../api/users.mutations.ts';
import { userQueryOptions } from '../api/users.queries.ts';
import { UserForm } from '../components/UserForm.tsx';
import { fullName } from '../format.ts';
import { UserFormPageLayout } from './UserFormPageLayout.tsx';

const route = getRouteApi('/users/$userId/edit');

export function EditUserPage() {
  const { userId } = route.useParams();
  const parsed = userIdParamSchema.safeParse({ id: userId });

  if (!parsed.success) return <UserNotFound />;
  // `key` remounts the form when navigating from one user to another.
  return <EditUserForm key={parsed.data.id} id={parsed.data.id} />;
}

function EditUserForm({ id }: { id: number }) {
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const isOnline = useOnlineStatus();
  const userQuery = useQuery(userQueryOptions(id));
  const updateUser = useUpdateUser(id);

  // Return to the list the user came from (keeping its page and sort);
  // after a direct link there is no history entry, so open the list instead.
  function goBack() {
    if (canGoBack) router.history.back();
    else navigate({ to: '/users' });
  }

  if (userQuery.isPending) {
    return (
      <UserFormPageLayout title="Edit user" description="Loading…">
        <div role="status" aria-busy="true" className="grid gap-5 sm:grid-cols-2">
          <span className="sr-only">Loading user…</span>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className={i === 2 ? 'space-y-2 sm:col-span-2' : 'space-y-2'}>
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-11 w-full" />
            </div>
          ))}
        </div>
      </UserFormPageLayout>
    );
  }

  if (userQuery.isError) {
    if (isApiError(userQuery.error) && userQuery.error.status === 404) return <UserNotFound />;
    return (
      <UserFormPageLayout title="Edit user" description="Something went wrong.">
        <div role="alert" className="space-y-3">
          <p className="text-sm text-muted-foreground">{userQuery.error.message}</p>
          <Button variant="outline" onClick={() => userQuery.refetch()}>
            Try again
          </Button>
        </div>
      </UserFormPageLayout>
    );
  }

  const user = userQuery.data;
  return (
    <UserFormPageLayout title={`Edit ${fullName(user)}`} description="Update the account details.">
      <UserForm
        defaultValues={{
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          role: user.role,
          status: user.status,
        }}
        submitLabel="Save changes"
        canSubmit={isOnline}
        onCancel={goBack}
        onSubmit={async (values) => {
          const updated = await updateUser.mutateAsync(values);
          toast.success(`${fullName(updated)} was updated.`);
          goBack();
        }}
      />
    </UserFormPageLayout>
  );
}

function UserNotFound() {
  return (
    <UserFormPageLayout title="User not found" description="It may have been deleted, or the link is wrong.">
      <Button asChild variant="outline">
        <Link to="/users">Back to all users</Link>
      </Button>
    </UserFormPageLayout>
  );
}
