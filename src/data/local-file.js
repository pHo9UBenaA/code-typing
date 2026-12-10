import { decodeSource, SourceError } from '../practice/source.js';

export async function readSource(file) {
  if (file.size > 1024 * 1024) throw new SourceError('Choose a file of 1 MiB or less.');
  return decodeSource(await file.arrayBuffer());
}
