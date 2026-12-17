type Workspace = { id: string; name: string };

export function isCabinetWorkspace(workspace: Workspace) {
  const name = workspace.name.trim().toLowerCase().replace(/\s+/g, " ");
  return /^cabinet transparency(?: ctrs)?(?: sarlu?)?$/.test(name);
}

export function preferCabinetWorkspace<T extends Workspace>(authorized: readonly T[]): T[] {
  const index = authorized.findIndex(isCabinetWorkspace);
  if (index <= 0) return [...authorized];
  return [authorized[index], ...authorized.slice(0, index), ...authorized.slice(index + 1)];
}
