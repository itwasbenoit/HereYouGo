// Chromium lets a page keep a pointer to a file on disk (no copy). We remember it so "Convert again"
// can read the original later with one permission tap. Other browsers never get here and ask for the file again.
const index = new Map<string, FileSystemFileHandle>()
const key = (f: File) => `${f.name}:${f.size}:${f.lastModified}`
export const rememberHandle = (f: File, h: FileSystemFileHandle) => { index.set(key(f), h) }
export const handleFor = (f: File) => index.get(key(f))
