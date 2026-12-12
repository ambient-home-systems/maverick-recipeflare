import type { ReactNode } from "react";

/**
 * The frame of the pages for someone not signed in: the app's name on the shell's navy,
 * and one card below it with its title on the red rule, as every page's is. No
 * navigation: everything it leads to needs a member.
 */
export function SignInFrame({
  title,
  children,
  footer,
}: {
  title: string;
  children: ReactNode;
  /** A line under the card, outside it: for what is not this page's main job. */
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-ground">
      <div className="on-shell bg-shell px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-16 text-on-shell md:pb-20">
        <p className="mx-auto max-w-[30rem] text-2xl font-bold md:text-3xl">Recipeflare</p>
      </div>
      <div className="-mt-10 flex-1 px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:-mt-12">
        <section
          aria-labelledby="sign-in-title"
          className="mx-auto max-w-[30rem] border border-rule bg-surface"
        >
          <div className="border-b-2 border-red-line px-4 pt-4 pb-2">
            <h1 id="sign-in-title" className="text-xl font-bold md:text-2xl">
              {title}
            </h1>
          </div>
          {children}
        </section>
        {footer ? <div className="mx-auto mt-4 max-w-[30rem] px-1 text-sm">{footer}</div> : null}
      </div>
    </div>
  );
}
