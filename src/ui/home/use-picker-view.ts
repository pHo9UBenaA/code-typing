import { useLayoutEffect, useReducer } from 'preact/hooks';

// A folder request can outlive its row when an ancestor collapses. Notify only
// the current view of that folder, including a row remounted during the request.
export function usePickerView(model, update = 'redraw') {
  const [, redraw] = useReducer((revision) => revision + 1, 0);
  useLayoutEffect(() => {
    model[update] = redraw;
    return () => {
      delete model[update];
    };
  }, [model, update]);
}
