import { createRouter, createWebHistory } from "vue-router";
import { isAuthenticated, checkAuthStatus } from "../api/auth";
import { setupAuthInterceptor } from "../api/client";
import LoginView from "../views/LoginView.vue";
import BookAddView from "../views/book/BookAddView.vue";
import ToReadView from "../views/library/ToReadView.vue";
import BookDetailView from "../views/book/BookDetailView.vue";
import BookEditView from "../views/book/BookEditView.vue";
import SettingsView from "../views/SettingsView.vue";
import CustomShelvesView from "../views/library/CustomShelvesView.vue";
import CustomShelfView from "../views/library/CustomShelfView.vue";
import TabLayout from "../layouts/TabLayout.vue";
import FinishedView from "../views/library/FinishedView.vue";
import AbandonedView from "../views/library/AbandonedView.vue";
import { createLibraryNavigation } from "./libraryNavigation";

declare module "vue-router" {
  interface RouteMeta {
    /** A page you browse books from: books opened from it link back to it, and it keeps its scroll position. */
    library?: boolean;
  }
}

const libraryNavigation = createLibraryNavigation();

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior: libraryNavigation.scrollBehavior,
  routes: [
    {
      path: "/login",
      name: "login",
      component: LoginView,
      meta: { requiresAuth: false },
    },
    {
      path: "/",
      component: TabLayout,
      meta: { library: true },
      children: [
        {
          path: "/shelves/to-read",
          alias: "/",
          name: "to-read",
          component: ToReadView,
          meta: { requiresAuth: true },
        },
        {
          path: "/shelves/finished",
          name: "finished",
          component: FinishedView,
          meta: { requiresAuth: true },
        },
        {
          path: "/shelves/abandoned",
          name: "abandoned",
          component: AbandonedView,
          meta: { requiresAuth: true },
        },
        {
          path: "/shelves",
          name: "custom-shelves",
          component: CustomShelvesView,
          meta: { requiresAuth: true },
        },
        {
          path: "/shelves/custom/:id(\\d+)",
          name: "custom-shelf",
          component: CustomShelfView,
          props: true,
          meta: { requiresAuth: true },
        },
      ],
    },
    {
      path: "/books/add",
      name: "book-add",
      component: BookAddView,
      meta: { requiresAuth: true },
    },
    {
      path: "/books/:id",
      name: "book-detail",
      component: BookDetailView,
      meta: { requiresAuth: true },
    },
    {
      path: "/books/:id/edit",
      name: "book-edit",
      component: BookEditView,
      meta: { requiresAuth: true },
    },
    {
      path: "/settings",
      name: "settings",
      component: SettingsView,
      meta: { requiresAuth: true },
    },
  ],
});

libraryNavigation.install(router);

// Setup API client to handle authentication errors
setupAuthInterceptor(router);

// Track if initial auth check has completed
let authCheckComplete = false;
let authCheckPromise: Promise<boolean> | null = null;

// Navigation guard
router.beforeEach(async (to) => {
  // On first navigation, verify auth status via API (HttpOnly cookies)
  if (!authCheckComplete) {
    if (!authCheckPromise) {
      authCheckPromise = checkAuthStatus();
    }
    await authCheckPromise;
    authCheckComplete = true;
  }

  const requiresAuth = to.meta.requiresAuth;

  if (requiresAuth && !isAuthenticated()) {
    // Redirect to login if route requires auth and user is not authenticated
    return { name: "login" };
  } else if (to.name === "login" && isAuthenticated()) {
    // Redirect to books if user is already authenticated and trying to access login
    return { name: "to-read" };
  }
});

export default router;
