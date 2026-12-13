import type { InviteSummary, MemberSummary, MySignIn } from "@recipeflare/schema";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { MembersScreen } from "../pages/manage/MembersScreen";
import { YourSignInScreen } from "../pages/manage/YourSignInScreen";
import { InviteScreen, type InviteState } from "../pages/signin/InviteScreen";
import { SetupScreen } from "../pages/signin/SetupScreen";
import { SignInScreen } from "../pages/signin/SignInScreen";
import type { SignInOutcome } from "../pages/signin/signInOutcome";
import { SignedOutBand, SignInAgainSheet } from "../shell/SignedOutBand";
import {
  INVITE_SCENE_LABELS,
  INVITE_SCENES,
  MEMBERS_SCENE_LABELS,
  MEMBERS_SCENES,
  SETUP_SCENE_LABELS,
  SETUP_SCENES,
  SIGN_IN_SCENE_LABELS,
  SIGN_IN_SCENES,
  YOUR_SIGN_IN_SCENE_LABELS,
  YOUR_SIGN_IN_SCENES,
} from "./scenes";

/** The day the mock's dates are counted from, so its words never change. */
const TODAY = "2026-12-12";
const at = (day: string, time = "18:30:00") => `${day}T${time}.000Z`;

/** As long as a phone takes to ask for a passkey, roughly: long enough to see the button working. */
const wait = (ms = 700) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const SCENE =
  "transition-rf inline-flex min-h-touch items-center rounded-md border border-rule-strong px-4 text-sm font-semibold no-underline";

type MockPath =
  | "/mock/sign-in"
  | "/mock/setup"
  | "/mock/invite"
  | "/mock/your-sign-in"
  | "/mock/members";

/** The box of scene links under a mock sign-in screen. Not part of the screen. */
function Controls<S extends string>({
  to,
  scenes,
  labels,
  scene,
  children,
}: {
  to: MockPath;
  scenes: readonly S[];
  labels: Record<S, string>;
  scene: S;
  children: ReactNode;
}) {
  return (
    <aside
      aria-label="Mock controls"
      className="print:hidden mx-3 mb-6 border border-dashed border-rule-strong bg-surface px-4 py-3 md:mx-6"
    >
      <h2 className="text-base font-bold">Mock controls</h2>
      <p className="mt-1 text-sm">{children}</p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {scenes.map((option) => (
          <li key={option}>
            <Link
              to={to}
              // One box serves five routes, each with its own scenes: the router cannot see that
              // the scene belongs to `to`, but each route's own validateSearch checks it.
              search={(option === scenes[0] ? {} : { scene: option }) as never}
              aria-current={option === scene ? "true" : undefined}
              className={`${SCENE} ${option === scene ? "bg-primary text-on-primary" : "bg-surface text-ink hover:bg-surface-sunk"}`}
            >
              {labels[option]}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex flex-wrap gap-x-4 text-sm">
        {(
          [
            ["/mock/sign-in", "Sign in"],
            ["/mock/setup", "Setup"],
            ["/mock/invite", "Invite"],
            ["/mock/your-sign-in", "Your sign-in"],
            ["/mock/members", "Members"],
          ] as const
        )
          .filter(([path]) => path !== to)
          .map(([path, name]) => (
            <Link
              key={path}
              to={path}
              className="inline-flex min-h-touch items-center font-semibold"
            >
              {name}
            </Link>
          ))}
        <Link to="/mock" className="inline-flex min-h-touch items-center font-semibold">
          All mock screens
        </Link>
      </p>
    </aside>
  );
}

/** What a passkey prompt answers, scene by scene. */
async function passkeyAnswer(scene: string): Promise<SignInOutcome> {
  await wait();
  if (scene === "refused") {
    return {
      ok: false,
      message:
        "That passkey is not one this household knows. If it was removed, ask the owner for an invite.",
    };
  }
  if (scene === "canceled") {
    return { ok: false, canceled: true };
  }
  return { ok: true };
}

const signInRoute = getRouteApi("/mock/sign-in");

/** Sign in, answered by the mock: a good passkey leads to the mock list. */
export function MockSignIn() {
  const { scene = "ready" } = signInRoute.useSearch();
  const navigate = useNavigate();
  return (
    <>
      <SignInScreen
        key={scene}
        onSignIn={async () => {
          const outcome = await passkeyAnswer(scene);
          if (outcome.ok) {
            void navigate({ to: "/mock/list", search: {} });
          }
          return outcome;
        }}
        needsSetup={
          scene === "needs-setup"
            ? { onSetUp: () => void navigate({ to: "/mock/setup", search: {} }) }
            : undefined
        }
        offline={scene === "offline"}
        unsupported={scene === "unsupported"}
      />
      <Controls
        to="/mock/sign-in"
        scenes={SIGN_IN_SCENES}
        labels={SIGN_IN_SCENE_LABELS}
        scene={scene}
      >
        Not part of the screen. A device that has never signed in, or has been signed out, opens
        here. A good passkey leads to the list; nothing is sent.
      </Controls>
    </>
  );
}

const setupRoute = getRouteApi("/mock/setup");

/** Setup, answered by the mock. Any secret is right, except in "Wrong secret". */
export function MockSetup() {
  const { scene = "first" } = setupRoute.useSearch();
  const navigate = useNavigate();
  return (
    <>
      <SetupScreen
        key={scene}
        ownerExists={scene === "owner"}
        onSetUp={async () => {
          await wait();
          if (scene === "wrong") {
            return {
              ok: false,
              field: "secret",
              message: "That is not the setup secret. Check it, then paste it again.",
            };
          }
          void navigate({ to: "/mock/list", search: {} });
          return { ok: true };
        }}
        notConfigured={scene === "not-configured"}
        offline={scene === "offline"}
      />
      <Controls to="/mock/setup" scenes={SETUP_SCENES} labels={SETUP_SCENE_LABELS} scene={scene}>
        Not part of the screen. Setup makes the first owner of an empty install, or a passkey for
        the owner of one that has one. Any secret is taken, except in Wrong secret.
      </Controls>
    </>
  );
}

const inviteRoute = getRouteApi("/mock/invite");

const OPEN_INVITE = {
  kind: "new",
  household: "The Rivera kitchen",
  invitedBy: "Sam",
  name: "Alex",
  expiresAt: at("2026-12-19"),
} as const;

/** Using an invite, answered by the mock. */
export function MockInvite() {
  const { scene = "new" } = inviteRoute.useSearch();
  return <InviteMock key={scene} scene={scene} />;
}

function InviteMock({ scene }: { scene: (typeof INVITE_SCENES)[number] }) {
  const navigate = useNavigate();
  // An invite used or run out while it was open ends: the page turns that refusal into
  // the ended frame, so nothing is offered that can only fail again.
  const [ended, setEnded] = useState(scene === "ended");
  const invite: InviteState =
    scene === "loading"
      ? { state: "loading" }
      : ended
        ? { state: "ended" }
        : {
            state: "open",
            info: scene === "passkey" ? { ...OPEN_INVITE, kind: "passkey" } : OPEN_INVITE,
          };
  return (
    <>
      <InviteScreen
        invite={invite}
        today={TODAY}
        onAccept={async () => {
          await wait();
          if (scene === "used") {
            setEnded(true);
            return { ok: false, message: "This invite has ended." };
          }
          if (scene !== "iphone") {
            void navigate({ to: "/mock/list", search: {} });
          }
          return { ok: true };
        }}
        signedInAs={
          scene === "signed-in"
            ? { name: "Sam", onSignOut: () => void navigate({ to: "/mock/invite", search: {} }) }
            : undefined
        }
        homeScreenNote={scene === "iphone"}
        offline={scene === "offline"}
      />
      <Controls to="/mock/invite" scenes={INVITE_SCENES} labels={INVITE_SCENE_LABELS} scene={scene}>
        Not part of the screen. An invite is a link the owner sends; it opens here. The household
        and the names are invented. On an iPhone the link opens in Safari, so the screen ends by
        sending them to the app.
      </Controls>
    </>
  );
}

const yourSignInRoute = getRouteApi("/mock/your-sign-in");

const SIGN_IN: MySignIn = {
  passkeys: [
    {
      id: "019b1a00-0000-7000-8000-000000000101",
      name: "iCloud Keychain",
      backedUp: true,
      createdAt: at("2026-12-01"),
      lastUsedAt: at(TODAY, "07:10:00"),
    },
    {
      id: "019b1a00-0000-7000-8000-000000000102",
      name: "Kitchen laptop",
      backedUp: false,
      createdAt: at("2026-12-03"),
      lastUsedAt: at("2026-12-09"),
    },
  ],
  devices: [
    {
      id: "019b1a00-0000-7000-8000-000000000201",
      name: "Sam's iPhone",
      scope: "import",
      createdAt: at("2026-12-02"),
      lastUsedAt: at("2026-12-11"),
    },
  ],
  sessions: [
    {
      id: "019b1a00-0000-7000-8000-000000000301",
      deviceName: "Safari on iPhone",
      createdAt: at("2026-12-01"),
      lastUsedAt: at(TODAY, "07:10:00"),
      current: true,
    },
    {
      id: "019b1a00-0000-7000-8000-000000000302",
      deviceName: "Chrome on Mac",
      createdAt: at("2026-12-03"),
      lastUsedAt: at("2026-12-09"),
      current: false,
    },
  ],
};

/** A token as the mock makes it: invented, the shape of a real one. */
const MOCK_TOKEN = "rfd_mock_7Qe2vXk9Lr4tWb8nHc3sJp6yAa1dZf5g";

/** Your sign-in on invented passkeys, tokens and sessions. Changes are kept in the page only. */
export function MockYourSignIn() {
  const { scene = "ready" } = yourSignInRoute.useSearch();
  return <YourSignInMock key={scene} scene={scene} />;
}

function YourSignInMock({ scene }: { scene: (typeof YOUR_SIGN_IN_SCENES)[number] }) {
  const [data, setData] = useState<MySignIn>(
    scene === "last-passkey" ? { ...SIGN_IN, passkeys: SIGN_IN.passkeys.slice(0, 1) } : SIGN_IN,
  );
  const [signingIn, setSigningIn] = useState(false);
  const [signedOut, setSignedOut] = useState(scene === "signed-out");
  const offline = scene === "offline";
  const shown = scene === "loading" || scene === "error" || signedOut ? null : data;

  return (
    <>
      {signedOut ? (
        <SignedOutBand
          workHeld={false}
          action={{ kind: "passkey", onOpen: () => setSigningIn(true) }}
        />
      ) : null}
      <YourSignInScreen
        data={shown}
        failed={scene === "error"}
        onRetry={() => {}}
        offline={offline}
        signedOut={signedOut}
        today={TODAY}
        onAddPasskey={async () => {
          await wait();
          setData((now) => ({
            ...now,
            passkeys: [
              ...now.passkeys,
              {
                id: `019b1a00-0000-7000-8000-${String(now.passkeys.length + 900).padStart(12, "0")}`,
                name: "Chrome on Android",
                backedUp: true,
                createdAt: at(TODAY),
                lastUsedAt: null,
              },
            ],
          }));
          return { ok: true };
        }}
        onRenamePasskey={async (id, name) => {
          await wait(400);
          setData((now) => ({
            ...now,
            passkeys: now.passkeys.map((key) => (key.id === id ? { ...key, name } : key)),
          }));
          return { ok: true };
        }}
        onRemovePasskey={async (id) => {
          await wait(400);
          setData((now) => ({ ...now, passkeys: now.passkeys.filter((key) => key.id !== id) }));
          return { ok: true };
        }}
        onMakeDevice={
          scene === "no-shortcut"
            ? undefined
            : async (name) => {
                await wait(400);
                setData((now) => ({
                  ...now,
                  devices: [
                    ...now.devices,
                    {
                      id: `019b1a00-0000-7000-8000-${String(now.devices.length + 900).padStart(12, "0")}`,
                      name,
                      scope: "import",
                      createdAt: at(TODAY),
                      lastUsedAt: null,
                    },
                  ],
                }));
                return { ok: true, token: MOCK_TOKEN };
              }
        }
        onRemoveDevice={async (id) => {
          await wait(400);
          setData((now) => ({ ...now, devices: now.devices.filter((device) => device.id !== id) }));
          return { ok: true };
        }}
        onSignOut={async () => {
          await wait(400);
          setSignedOut(true);
          return { ok: true };
        }}
        onSignOutEverywhere={async () => {
          await wait(400);
          setSignedOut(true);
          return { ok: true };
        }}
        onCopy={async () => true}
      />
      <SignInAgainSheet
        open={signingIn}
        onClose={() => setSigningIn(false)}
        name="Sam"
        offline={offline}
        onSignIn={async () => {
          const outcome = await passkeyAnswer("ready");
          if (outcome.ok) {
            setSigningIn(false);
            setSignedOut(false);
          }
          return outcome;
        }}
      />
      <Controls
        to="/mock/your-sign-in"
        scenes={YOUR_SIGN_IN_SCENES}
        labels={YOUR_SIGN_IN_SCENE_LABELS}
        scene={scene}
      >
        Not part of the screen. Every member's own, in Manage. Changes stay in this page. Signing
        out shows the band, whose Sign in again opens the passkey sheet over the page; in the app
        the band sits above the header. The passkeys, tokens and sessions are invented.
      </Controls>
    </>
  );
}

const membersRoute = getRouteApi("/mock/members");

const MEMBERS: MemberSummary[] = [
  {
    id: "019b1a00-0000-7000-8000-000000000001",
    email: "sam@example.com",
    displayName: "Sam",
    role: "owner",
    disabled: false,
    passkeys: 2,
    devices: 1,
    lastSignedInAt: at(TODAY, "07:10:00"),
  },
  {
    id: "019b1a00-0000-7000-8000-000000000002",
    email: null,
    displayName: "Alex",
    role: "member",
    disabled: false,
    passkeys: 1,
    devices: 0,
    lastSignedInAt: at("2026-12-10"),
  },
  {
    id: "019b1a00-0000-7000-8000-000000000003",
    email: null,
    displayName: "Grandma Rose",
    role: "member",
    disabled: true,
    passkeys: 1,
    devices: 0,
    lastSignedInAt: at("2026-11-20"),
  },
];

const INVITES: InviteSummary[] = [
  {
    id: "019b1a00-0000-7000-8000-000000000401",
    memberId: null,
    name: "Jordan",
    createdAt: at("2026-12-10"),
    expiresAt: at("2026-12-17"),
  },
  {
    id: "019b1a00-0000-7000-8000-000000000402",
    memberId: "019b1a00-0000-7000-8000-000000000002",
    name: "Alex",
    createdAt: at("2026-12-11"),
    expiresAt: at("2026-12-18"),
  },
];

/** Members on invented people. Changes are kept in the page only. */
export function MockMembers() {
  const { scene = "ready" } = membersRoute.useSearch();
  return <MembersMock key={scene} scene={scene} />;
}

function MembersMock({ scene }: { scene: (typeof MEMBERS_SCENES)[number] }) {
  const [members, setMembers] = useState(MEMBERS);
  const [invites, setInvites] = useState(INVITES);
  const refused = scene === "refused";
  const loaded = scene !== "loading" && scene !== "error";
  const change = (id: string, edit: Partial<MemberSummary>) =>
    setMembers((now) => now.map((member) => (member.id === id ? { ...member, ...edit } : member)));

  return (
    <>
      <MembersScreen
        members={loaded ? members : null}
        invites={loaded ? invites : null}
        failed={scene === "error"}
        onRetry={() => {}}
        offline={scene === "offline"}
        today={TODAY}
        onInvite={async (invite) => {
          await wait(400);
          if (refused) {
            return { ok: false, message: "The invite could not be made. Nothing was changed." };
          }
          setInvites((now) => [
            ...now,
            {
              id: `019b1a00-0000-7000-8000-${String(now.length + 900).padStart(12, "0")}`,
              memberId: "memberId" in invite ? invite.memberId : null,
              name: invite.name ?? null,
              createdAt: at(TODAY),
              expiresAt: at("2026-12-19"),
            },
          ]);
          return { ok: true, link: `${window.location.origin}/invite#rfi_mock_Hn4kQ8zT2wYc6Lp1` };
        }}
        onCancelInvite={async (id) => {
          await wait(400);
          if (refused) {
            return { ok: false, message: "The invite could not be canceled. Try again." };
          }
          setInvites((now) => now.filter((invite) => invite.id !== id));
          return { ok: true };
        }}
        onUpdate={async (id, edit) => {
          await wait(400);
          if (refused) {
            return {
              ok: false,
              field: "email",
              message: "Another member has that address. An address belongs to one member.",
            };
          }
          change(id, edit);
          return { ok: true };
        }}
        onSetDisabled={async (id, disabled) => {
          await wait(400);
          change(id, { disabled });
          return { ok: true };
        }}
        onSignOutMember={async () => {
          await wait(400);
          return { ok: true };
        }}
        onShare={async () => true}
        onCopy={async () => true}
      />
      <Controls
        to="/mock/members"
        scenes={MEMBERS_SCENES}
        labels={MEMBERS_SCENE_LABELS}
        scene={scene}
      >
        Not part of the screen. The owner's, in Manage. Changes stay in this page, and an invite's
        link is invented. In Changes refused, saving a member is refused for their address.
      </Controls>
    </>
  );
}
