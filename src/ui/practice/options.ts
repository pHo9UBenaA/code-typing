import { planSegments } from '../../practice/options.ts';
import type { Limits } from '../../practice/source.ts';
import type { Analysis } from '../../syntax/analyze.ts';
import { languages, type LessonLanguage } from '../../syntax/languages.ts';
import { modeKey, modeOptions } from '../../practice/mode.ts';

export function applicableMode(preference: string | undefined, language: LessonLanguage | null) {
  const options = modeOptions(preference);
  const rules = language && languages[language];
  return modeKey({
    ...options,
    comments: !!rules?.comments && options.comments,
    terminators: !!rules && 'terminators' in rules && options.terminators,
  });
}

export function lessonOptions(text: string, language: LessonLanguage | null) {
  let analysis: Promise<Analysis> | undefined;

  return {
    async project(mode: string | undefined, limits: Partial<Limits> = {}) {
      const options = { ...limits, ...modeOptions(mode) };
      if (!language || (!options.comments && !options.terminators))
        return planSegments(text, [], options);
      analysis ??= import('../../syntax/load.ts')
        .then(({ loadRanges }) => loadRanges(text, language))
        .catch((error: unknown) => {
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
      return planSegments(text, skipped, options);
    },
  };
}
