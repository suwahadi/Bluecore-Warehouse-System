export const MAX_FILE_BYTES = 80 * 1024 * 1024

export const uploadSizeProblem = (bytes: number): string | null => (bytes > MAX_FILE_BYTES ? 'File lebih dari 80 MB.' : null)
