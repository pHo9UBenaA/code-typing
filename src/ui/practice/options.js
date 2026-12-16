import { projectSegments } from '../../practice/options.js';

import { modeKey, modeOptions } from '../../practice/mode.js';

export function applicableMode(preference, language) {
  const options = modeOptions(preference);
  return modeKey({
    ...options,
    comments: language && options.comments,
    terminators: language && language !== 'python' && options.terminators,
  });
}

export function lessonOptions(text, language, limits) {
  const full = projectSegments(text, [], limits);
  let analysis;

  return {
    full,
    async project(mode) {
      const options = { ...modeOptions(mode), ...limits };
      if (!options.comments && !options.terminators) return projectSegments(text, [], options);
      analysis ??= import('../../syntax/load.js')
        .then(({ loadRanges }) => loadRanges(text, language))
        .catch((error) => {
          analysis = undefined;
          throw error;
        });
      const { comments, terminators } = await analysis;
      const skipped =
        options.comments && options.terminators
          ? [...comments, ...terminators]
          : options.comments
            ? comments
            : terminators;
      return projectSegments(text, skipped, options);
    },
  };
}
