import { decodeSource, maxSourceBytes, SourceError } from '../practice/source.ts';

export async function readSource(file: Pick<Blob, 'size' | 'arrayBuffer'>) {
  if (file.size > maxSourceBytes) throw new SourceError('Choose a file of 1 MiB or less.');
  return decodeSource(await file.arrayBuffer());
}
