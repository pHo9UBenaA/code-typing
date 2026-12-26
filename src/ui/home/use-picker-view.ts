import { useLayoutEffect, useReducer } from 'preact/hooks';

// A folder request can outlive its row when an ancestor collapses. Notify only
// the current view of that folder, including a row remounted during the request.
type Update = 'redraw' | 'updateWarning' | 'updateSelection' | 'updateNotice';
export type PickerView = Partial<Record<Update, () => void>>;

export function usePickerView(model: PickerView, update: Update = 'redraw') {
  const [, redraw] = useReducer<number, void>((revision) => revision + 1, 0);
  useLayoutEffect(() => {
    model[update] = redraw;
    return () => {
      delete model[update];
    };
  }, [model, update]);
}
