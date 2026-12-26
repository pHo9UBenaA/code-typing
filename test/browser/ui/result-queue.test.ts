import { expect, it, vi } from 'vitest';
import { resultQueue } from '../../../src/ui/practice/result-queue.ts';
import { score } from '../score.ts';

it('ignores an obsolete in-flight pass without delaying or discarding a new generation', async () => {
  const old = Promise.withResolvers();
  const save = vi.fn().mockReturnValueOnce(old.promise).mockResolvedValue(true);
  const change = vi.fn();
  const refresh = vi.fn();
  const queue = resultQueue(change, refresh, save);
  await queue.retry(0);
  expect(save).not.toHaveBeenCalled();
  expect(change).not.toHaveBeenCalled();
  const pending = queue.complete(score('old'), 0);
  queue.discard();
  expect(change).toHaveBeenLastCalledWith({ pending: [], saving: false });
  await queue.complete(score('new'), 'next');
  expect(save).toHaveBeenLastCalledWith([score('new')], 'next');
  expect(change).toHaveBeenLastCalledWith({ pending: [], saving: false });
  old.resolve(false);
  await pending;
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledTimes(2);
});

it('drops queued scores from a cleared generation even when another completion is waiting', async () => {
  const save = vi.fn().mockResolvedValue(false);
  const change = vi.fn();
  const queue = resultQueue(change, vi.fn(), save);
  const pass = queue.complete(score('a'), 0);
  await Promise.all([pass, queue.complete(score('b'), 0)]);
  expect(change).toHaveBeenLastCalledWith({ pending: [], saving: false });
  expect(save).toHaveBeenCalledTimes(1);
});

it('coalesces completions without turning a failed write into a retry loop', async () => {
  const first = Promise.withResolvers();
  const save = vi.fn().mockReturnValueOnce(first.promise).mockRejectedValue(new Error('offline'));
  const change = vi.fn();
  const queue = resultQueue(change, vi.fn(), save);
  const pending = queue.complete(score('1'), 0);
  const second = queue.complete(score('2'), 0);
  const third = queue.complete(score('3'), 0);
  first.reject(new Error('offline'));
  await Promise.all([pending, second, third]);
  expect(save).toHaveBeenCalledTimes(2);
  expect(change).toHaveBeenLastCalledWith({
    pending: [score('1'), score('2'), score('3')],
    saving: false,
  });
  save.mockResolvedValue(true);
  await queue.retry(0);
  expect(change).toHaveBeenLastCalledWith({ pending: [], saving: false });
});
