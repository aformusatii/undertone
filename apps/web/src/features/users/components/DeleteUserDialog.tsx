import type { User } from '@app/shared';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog.tsx';
import { Button } from '@/components/ui/button.tsx';
import { useDeleteUser } from '../api/users.mutations.ts';
import { fullName } from '../format.ts';

type DeleteUserDialogProps = {
  /** The user to delete; `null` keeps the dialog closed. */
  user: User | null;
  onClose: () => void;
  onDeleted: (user: User) => void;
};

export function DeleteUserDialog({ user, onClose, onDeleted }: DeleteUserDialogProps) {
  const deleteUser = useDeleteUser();

  function handleConfirm() {
    if (!user) return;
    deleteUser.mutate(user.id, {
      onSuccess: () => {
        toast.success(`${fullName(user)} was deleted.`);
        onDeleted(user);
        onClose();
      },
      onError: (error) => {
        toast.error('Could not delete the user.', { description: error.message });
      },
    });
  }

  return (
    <AlertDialog
      open={user !== null}
      onOpenChange={(open) => {
        // Do not let Escape/overlay close the dialog mid-request.
        if (!open && !deleteUser.isPending) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {user ? fullName(user) : 'user'}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes <span className="font-medium text-foreground">{user?.email}</span>. This
            cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleteUser.isPending}>Cancel</AlertDialogCancel>
          {/* A plain Button (not AlertDialogAction) so the dialog stays open
              until the request finishes and can show the pending state. */}
          <Button variant="destructive" onClick={handleConfirm} disabled={deleteUser.isPending}>
            {deleteUser.isPending ? 'Deleting…' : 'Delete user'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
