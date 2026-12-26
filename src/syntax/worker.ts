import { analyzeSource } from './analyze.ts';
import type { AnalysisRequest } from './load.ts';

self.onmessage = async ({
  data: { text, coreURL, grammarURL, language },
}: MessageEvent<AnalysisRequest>) => {
  try {
    self.postMessage(await analyzeSource(text, coreURL, grammarURL, language));
  } catch {
    self.postMessage(null);
  }
};
