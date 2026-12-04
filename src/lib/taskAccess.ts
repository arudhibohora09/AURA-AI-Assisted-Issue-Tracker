/** Administrators may delete any ticket; everyone else only the tickets they created themselves. */
export function canDeleteTask(user: { id: string; role: string }, task: { createdById: string }): boolean {
  return user.role === 'ADMIN' || task.createdById === user.id;
}
