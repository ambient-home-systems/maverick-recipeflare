import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { SharedScreen } from "../pages/add/SharedScreen";
import { sharedLink, whatLinkIs } from "../pages/add/sharedLink";
import { SHARED_SCENE_LABELS, SHARED_SCENES, type SharedScene } from "./scenes";

const route = getRouteApi("/mock/shared");

// Invented shares, worded as the apps word them: the link after words of their own.
const SHARES: Record<SharedScene, { text?: string; url?: string }> = {
  video: { text: "Check out this video! https://vm.tiktok.com/ZMabc123/" },
  page: { url: "https://kitchen.example.com/recipes/chicken-traybake" },
  recipe: { text: "https://www.youtube.com/watch?v=ExAmPlE0001" },
  waiting: { text: "https://www.instagram.com/reel/ExAmPlE0002/" },
  nothing: { text: "Easy chicken traybake for busy nights" },
  offline: { text: "Check out this video! https://vm.tiktok.com/ZMabc123/" },
};

const SCENE =
  "transition-rf inline-flex min-h-touch items-center rounded-md border border-rule-strong px-4 text-sm font-semibold no-underline";

/** The shared page on invented shares. Import and Not now lead to the list; nothing is sent. */
export function MockShared() {
  const { scene = "video" } = route.useSearch();
  const navigate = useNavigate();
  const link = sharedLink(SHARES[scene]);
  const toList = () => void navigate({ to: "/mock/list", search: { scene: "videos" } });

  return (
    <>
      <SharedScreen
        link={link}
        what={link === null ? undefined : whatLinkIs(link)}
        already={{
          recipe:
            scene === "recipe"
              ? {
                  title: "The crispiest roast potatoes",
                  onOpen: () =>
                    void navigate({
                      to: "/mock/recipe/$slug",
                      params: { slug: "roast-chicken-with-lemon-and-thyme" },
                      search: {},
                    }),
                }
              : undefined,
          waiting:
            scene === "waiting"
              ? {
                  ready: true,
                  onOpen: () =>
                    void navigate({ to: "/mock/review", search: { scene: "video-heard" } }),
                }
              : undefined,
        }}
        onImport={toList}
        onNotNow={toList}
        onAdd={() => void navigate({ to: "/mock/add", search: {} })}
        offline={scene === "offline"}
      />
      <aside
        aria-label="Mock controls"
        className="print:hidden mx-3 mb-6 border border-dashed border-rule-strong px-4 py-3 md:mx-6"
      >
        <h2 className="text-base font-bold">Mock controls</h2>
        <p className="mt-1 text-sm">
          Not part of the screen. On an Android phone with the app installed, sharing a link to
          Recipeflare opens this page. Import and Not now lead to the list; nothing is sent. The
          shares are invented.
        </p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {SHARED_SCENES.map((option) => (
            <li key={option}>
              <Link
                to="/mock/shared"
                search={option === "video" ? {} : { scene: option }}
                aria-current={option === scene ? "true" : undefined}
                className={`${SCENE} ${option === scene ? "bg-primary text-on-primary" : "bg-surface text-ink hover:bg-surface-sunk"}`}
              >
                {SHARED_SCENE_LABELS[option]}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm">
          <Link to="/mock" className="inline-flex min-h-touch items-center font-semibold">
            All mock screens
          </Link>
        </p>
      </aside>
    </>
  );
}
