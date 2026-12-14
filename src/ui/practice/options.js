import { projectSegments } from '../../practice/options.js';

export function applicableMode(preference, language) {
  if (!language) return undefined;
  if (language !== 'python') return preference;
  return preference === 'comments' || preference === 'both' ? 'comments' : undefined;
}

export function lessonOptions(text, language) {
  const full = projectSegments(text, []);
  let analysis;

  return {
    full,
    async project(mode) {
      analysis ??= import('../../syntax/load.js')
        .then(({ loadRanges }) => loadRanges(text, language))
        .catch((error) => {
          analysis = undefined;
          throw error;
        });
      const { comments, terminators } = await analysis;
      const skipped =
        mode === 'both'
          ? [...comments, ...terminators]
          : mode === 'comments'
            ? comments
            : terminators;
      return projectSegments(text, skipped);
    },
  };
}
