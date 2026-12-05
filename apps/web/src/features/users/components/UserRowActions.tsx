import type { User } from '@app/shared';
import { Link } from '@tanstack/react-router';
import { PencilIcon, Trash2Icon } from 'lucide-react';
import { OFFLINE_MESSAGE_ID } from '@/components/OfflineBanner.tsx';
import { Button } from '@/components/ui/button.tsx';
import { fullName } from '../format.ts';

type UserRowActionsProps = {
  user: User;
  onDelete: (user: User) => void;
  /** False while offline: the buttons stay visible but cannot be used. */
  canMutate: boolean;
};

export function UserRowActions({ user, onDelete, canMutate }: UserRowActionsProps) {
  const name = fullName(user);
  const offlineProps = canMutate ? {} : { 'aria-describedby': OFFLINE_MESSAGE_ID };

  return (
    <div className="flex items-center justify-end gap-1">
      {canMutate ? (
        <Button asChild variant="ghost" size="icon" aria-label={`Edit ${name}`}>
          <Link to="/users/$userId/edit" params={{ userId: String(user.id) }}>
            <PencilIcon />
          </Link>
        </Button>
      ) : (
        <Button variant="ghost" size="icon" disabled aria-label={`Edit ${name}`} {...offlineProps}>
          <PencilIcon />
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        aria-label={`Delete ${name}`}
        disabled={!canMutate}
        onClick={() => onDelete(user)}
        {...offlineProps}
      >
        <Trash2Icon />
      </Button>
    </div>
  );
}
