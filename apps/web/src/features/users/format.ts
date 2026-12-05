const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** "Jan 5, 2026" in the viewer's locale. */
export function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

export function fullName(user: { firstName: string; lastName: string }): string {
  return `${user.firstName} ${user.lastName}`;
}
