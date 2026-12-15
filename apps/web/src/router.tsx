import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  type RouterHistory,
} from "@tanstack/react-router";
import {
  validateMockAddSearch,
  validateMockAiLogSearch,
  validateMockAiModelsSearch,
  validateMockCaptureSearch,
  validateMockCookSearch,
  validateMockEditorSearch,
  validateMockInviteSearch,
  validateMockListSearch,
  validateMockMembersSearch,
  validateMockRecipeSearch,
  validateMockReportSearch,
  validateMockReviewSearch,
  validateMockSetupSearch,
  validateMockSharedSearch,
  validateMockSignInSearch,
  validateMockYourSignInSearch,
} from "./mock/scenes";
import { AddPage } from "./pages/AddPage";
import { AiLogPage } from "./pages/AiLogPage";
import { AiModelsPage } from "./pages/AiModelsPage";
import { sharedFrom } from "./pages/add/sharedLink";
import { CapturePage } from "./pages/CapturePage";
import { CookPage } from "./pages/CookPage";
import { EditRecipePage, NewRecipePage, ReviewImportPage } from "./pages/EditorPage";
import { ImportReportPage } from "./pages/ImportReportPage";
import { ManageListPage, ManagePage } from "./pages/ManagePage";
import { MembersPage } from "./pages/MembersPage";
import { RecipePage } from "./pages/RecipePage";
import { RecipesPage } from "./pages/RecipesPage";
import { recipeSearch } from "./pages/recipe/recipeFacts";
import { type ListSearch, parseListSearch, toListSearch } from "./pages/recipes/listState";
import { SharedPage } from "./pages/SharedPage";
import { InvitePage, SetupPage, SignInPage, validateSignInSearch } from "./pages/SignInPages";
import { YourSignInPage } from "./pages/YourSignInPage";
import { AppShell } from "./shell/AppShell";
import { EmptyState } from "./ui/Notice";
import { Page } from "./ui/Page";

const rootRoute = createRootRoute({
  component: AppShell,
  notFoundComponent: () => (
    <Page title="Not found">
      <EmptyState title="There is no page here">
        The address may be mistyped, or the recipe may have been renamed or deleted.
      </EmptyState>
    </Page>
  ),
});

type RouteComponent = NonNullable<Parameters<typeof createRoute>[0]["component"]>;

const at = <TPath extends string>(path: TPath, component: RouteComponent) =>
  createRoute({ getParentRoute: () => rootRoute, path, component });

// The mock screens load on demand, so the fixture recipes they draw from stay
// out of the bundle everyone downloads.
const MockIndex = lazyRouteComponent(() => import("./mock/MockIndex"), "MockIndex");
const MockTokens = lazyRouteComponent(() => import("./mock/MockTokens"), "MockTokens");
const MockComponents = lazyRouteComponent(() => import("./mock/MockComponents"), "MockComponents");
const MockFixtures = lazyRouteComponent(() => import("./mock/MockFixtures"), "MockFixtures");

const mockListRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/list",
  validateSearch: validateMockListSearch,
  component: lazyRouteComponent(() => import("./mock/MockList"), "MockList"),
});
const mockAddRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/add",
  validateSearch: validateMockAddSearch,
  component: lazyRouteComponent(() => import("./mock/MockAdd"), "MockAdd"),
});
const mockSharedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/shared",
  validateSearch: validateMockSharedSearch,
  component: lazyRouteComponent(() => import("./mock/MockShared"), "MockShared"),
});
const mockSignInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/sign-in",
  validateSearch: validateMockSignInSearch,
  component: lazyRouteComponent(() => import("./mock/MockSignIn"), "MockSignIn"),
});
const mockSetupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/setup",
  validateSearch: validateMockSetupSearch,
  component: lazyRouteComponent(() => import("./mock/MockSignIn"), "MockSetup"),
});
const mockInviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/invite",
  validateSearch: validateMockInviteSearch,
  component: lazyRouteComponent(() => import("./mock/MockSignIn"), "MockInvite"),
});
const mockYourSignInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/your-sign-in",
  validateSearch: validateMockYourSignInSearch,
  component: lazyRouteComponent(() => import("./mock/MockSignIn"), "MockYourSignIn"),
});
const mockMembersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/members",
  validateSearch: validateMockMembersSearch,
  component: lazyRouteComponent(() => import("./mock/MockSignIn"), "MockMembers"),
});
const mockCaptureRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/capture",
  validateSearch: validateMockCaptureSearch,
  component: lazyRouteComponent(() => import("./mock/MockCapture"), "MockCapture"),
});
const mockAiLogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/ai-log",
  validateSearch: validateMockAiLogSearch,
  component: lazyRouteComponent(() => import("./mock/MockAiLog"), "MockAiLog"),
});
const mockAiModelsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/ai-models",
  validateSearch: validateMockAiModelsSearch,
  component: lazyRouteComponent(() => import("./mock/MockAiModels"), "MockAiModels"),
});
const mockReportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/report",
  validateSearch: validateMockReportSearch,
  component: lazyRouteComponent(() => import("./mock/MockReport"), "MockReport"),
});

const mockRecipeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/recipe/$slug",
  validateSearch: validateMockRecipeSearch,
  component: lazyRouteComponent(() => import("./mock/MockRecipe"), "MockRecipe"),
});

const mockEditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/edit/$slug",
  validateSearch: validateMockEditorSearch,
  component: lazyRouteComponent(() => import("./mock/MockEditor"), "MockEdit"),
});
const mockNewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/new",
  validateSearch: validateMockEditorSearch,
  component: lazyRouteComponent(() => import("./mock/MockEditor"), "MockNew"),
});
const mockReviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/review",
  validateSearch: validateMockReviewSearch,
  component: lazyRouteComponent(() => import("./mock/MockEditor"), "MockReview"),
});

const mockCookRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mock/cook/$slug",
  validateSearch: validateMockCookSearch,
  component: lazyRouteComponent(() => import("./mock/MockCook"), "MockCook"),
});

// What the list shows is in its address: the search text, the filters and the sort.
const recipesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: (raw: Record<string, unknown>): ListSearch => toListSearch(parseListSearch(raw)),
  component: RecipesPage,
});

const recipeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/recipes/$slug",
  // The scale and the measures are in the address, so a reload or a shared link keeps them.
  validateSearch: recipeSearch,
  component: RecipePage,
});

// The share sheet's way in. What was shared is in the address: a title, a text and a link.
const sharedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/add/shared",
  validateSearch: sharedFrom,
  component: SharedPage,
});

const cookRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/recipes/$slug/cook",
  // The scale the recipe was showing when Cook was pressed, and the measures, which stay in the address.
  validateSearch: recipeSearch,
  component: CookPage,
});

// Sign in: the page to come back to is in the address, a path of this app's only.
const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-in",
  validateSearch: validateSignInSearch,
  component: SignInPage,
});

const routeTree = rootRoute.addChildren([
  recipesRoute,
  // "new" can never be a recipe's slug: the shared slug function keeps clear of it.
  at("/recipes/new", NewRecipePage),
  recipeRoute,
  at("/recipes/$slug/edit", EditRecipePage),
  cookRoute,
  at("/add", AddPage),
  at("/add/photos", CapturePage),
  sharedRoute,
  at("/imports/$id/review", ReviewImportPage),
  at("/manage", ManagePage),
  // Not one of the lists. A fixed address is matched before `$list`.
  at("/manage/import-report", ImportReportPage),
  at("/manage/ai-log", AiLogPage),
  at("/manage/ai-models", AiModelsPage),
  at("/manage/sign-in", YourSignInPage),
  at("/manage/members", MembersPage),
  at("/manage/$list", ManageListPage),
  signInRoute,
  at("/setup", SetupPage),
  at("/invite", InvitePage),
  at("/mock", MockIndex),
  at("/mock/tokens", MockTokens),
  at("/mock/components", MockComponents),
  at("/mock/fixtures", MockFixtures),
  mockListRoute,
  mockAddRoute,
  mockSharedRoute,
  mockCaptureRoute,
  mockSignInRoute,
  mockSetupRoute,
  mockInviteRoute,
  mockYourSignInRoute,
  mockMembersRoute,
  mockReportRoute,
  mockAiLogRoute,
  mockAiModelsRoute,
  mockRecipeRoute,
  mockEditRoute,
  mockNewRoute,
  mockReviewRoute,
  mockCookRoute,
]);

/** Builds the router. Tests pass a memory history to start at a chosen address. */
export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, history, defaultPreload: "intent" });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
