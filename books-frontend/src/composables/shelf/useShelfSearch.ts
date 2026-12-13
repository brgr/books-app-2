import { computed, inject, onBeforeUnmount, provide, shallowRef, type InjectionKey, type Ref } from "vue";

/** What a shelf reports back to the search it sits in. The search uses it to tell when all its shelves are empty. */
export interface ShelfState {
  /** True once the shelf's first page has resolved at least once. */
  loaded: boolean;
  /** How many books the shelf shows: with a search, only the matching ones. */
  count: number;
}

/** What a shelf search shares with every shelf inside it. */
export interface ShelfSearchContext {
  /** The search text. Every shelf inside the search loads only books whose title or author contains this text. */
  searchQuery: Readonly<Ref<string>>;
  registerShelf: (state: Ref<ShelfState>) => void;
}

const shelfSearchKey = Symbol("shelf-search") as InjectionKey<ShelfSearchContext>;

/**
 * Gives every BookShelf inside the calling component the search text, and collects what each shelf
 * reports back. Returns whether all of those shelves have loaded and show no books.
 */
export function provideShelfSearch(state: Pick<ShelfSearchContext, "searchQuery">) {
  // A shallowRef keeps the state refs the shelves report intact instead of unwrapping them. It only reacts
  // to reassignment: when a shelf comes or goes with the v-ifs around it, the list is replaced, not mutated.
  const registered = shallowRef<Ref<ShelfState>[]>([]);

  function registerShelf(shelfState: Ref<ShelfState>) {
    registered.value = [...registered.value, shelfState];
    // Runs in the registering shelf's scope, so a shelf drops out of the registry as it unmounts
    onBeforeUnmount(() => {
      registered.value = registered.value.filter((candidate) => candidate !== shelfState);
    });
  }

  provide(shelfSearchKey, { ...state, registerShelf });

  return {
    /** Every shelf inside the search has loaded and shows no books. */
    allShelvesEmpty: computed(
      () =>
        registered.value.length > 0 && registered.value.every((shelf) => shelf.value.loaded && shelf.value.count === 0),
    ),
  };
}

export function useShelfSearch(): ShelfSearchContext {
  const context = inject(shelfSearchKey);

  if (!context) {
    throw new Error("useShelfSearch() requires an ancestor that calls provideShelfSearch()");
  }

  return context;
}
