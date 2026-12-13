import { onBeforeUnmount, shallowReadonly, shallowRef, watch, type Ref } from "vue";

/** A copy of `source` that follows it once `source` has stopped changing for `delay` ms. */
export function useDebouncedRef<T>(source: Ref<T>, delay: number): Readonly<Ref<T>> {
  const debounced = shallowRef(source.value);

  let timer: ReturnType<typeof setTimeout> | undefined;
  watch(source, (value) => {
    clearTimeout(timer);
    timer = setTimeout(() => (debounced.value = value), delay);
  });
  onBeforeUnmount(() => clearTimeout(timer));

  return shallowReadonly(debounced);
}
