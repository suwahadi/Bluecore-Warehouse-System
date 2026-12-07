import path from 'node:path'

export const resolveInside = (root: string, relativePath: string): string | null => {
  const resolved = path.resolve(root, relativePath)
  const relative = path.relative(root, resolved)
  if (relative === '' || relative.split(path.sep)[0] === '..' || path.isAbsolute(relative)) return null
  return resolved
}
