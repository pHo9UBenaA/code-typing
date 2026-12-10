import { decodeSource, maxSourceBytes, SourceError } from '../practice/source.js';

export async function readSource(file) {
  if (file.size > maxSourceBytes) throw new SourceError('Choose a file of 1 MiB or less.');
  return decodeSource(await file.arrayBuffer());
}
