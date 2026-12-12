import type { ReactNode } from "react";

/**
 * A page's card stack: the heading sits on the red rule, the way a title sits
 * on the top line of an index card, and the content follows on card white.
 */
export function Page({
  title,
  aside,
  children,
  id,
  labelledBy,
  joined = false,
  asideBeside = false,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  id?: string;
  /** For a stack that is a tab panel: the id of the tab that labels it. */
  labelledBy?: string;
  /** True when divider tabs sit directly above: the selected tab overlaps the stack's top rule. */
  joined?: boolean;
  /** True when the aside is a control that stays beside the title, and a long title wraps instead. */
  asideBeside?: boolean;
}) {
  return (
    <section
      id={id}
      role={labelledBy ? "tabpanel" : undefined}
      aria-labelledby={labelledBy}
      className={`mx-3 mb-6 border border-rule bg-surface md:mx-6 print:m-0 print:border-0 ${joined ? "" : "mt-3 md:mt-6"}`}
    >
      <div
        className={`flex justify-between gap-x-4 gap-y-1 border-b-2 border-red-line px-4 pt-4 pb-2 ${
          asideBeside ? "items-start" : "flex-wrap items-baseline"
        }`}
      >
        <h1 className={`text-xl font-bold md:text-2xl ${asideBeside ? "min-w-0 self-center" : ""}`}>
          {title}
        </h1>
        {aside ? (
          <div className={asideBeside ? "-my-2 -mr-2 flex-none" : "whitespace-nowrap text-sm"}>
            {aside}
          </div>
        ) : null}
      </div>
      {children}
    </section>
  );
}
