import { useState } from "react";
import { useMediaQuery } from "@react-hook/media-query";
import { GTPIcon } from "@/components/layout/GTPIcon";
import { SectionTitle, SectionDescription, SectionButtonLink } from "@/components/layout/TextHeadingComponents";
import InfoButton from "@/components/GTPComponents/GTPInfoButton";
import Card, { Callout } from "./_components/Card";
import { ACCENT_BG, AccentColor } from "./_components/colors";

// Ethereum's move to post-quantum (and post-AI) security, step by step. Hand-written from
// the sources below rather than read from data, and it moves weekly: check Forkcast and
// update STEPS and AS_OF together.
const AS_OF = "Dec 9, 2026";

const SOURCES = [
  { name: "Ethlabs, Making Ethereum future-proof (Dec 8, 2026)", href: "https://ethlabs.org" },
  { name: "Ethereum Foundation, PQAI #2 (Dec 8, 2026)", href: "https://blog.ethereum.org/2026/12/08/pqai-2" },
  { name: "Forkcast, PQAI Transition", href: "https://forkcast.org/pqai/" },
];

const STEPS: { status: string; color: AccentColor; title: string; text: string }[] = [
  {
    status: "Possible today",
    color: "turquoise",
    title: "Quantum-safe accounts",
    text: "Accounts with post-quantum signatures already work on Ethereum, without an upgrade, but are still too complex to recommend. An easier way to switch is the focus of the coming weeks.",
  },
  {
    status: "Testing",
    color: "yellow",
    title: "Test networks",
    text: "Test networks already run quantum-safe transactions. The next one, launching in December, adds moving an existing account to a quantum-safe key while keeping its address.",
  },
  {
    status: "Target Q1 2027",
    color: "neutral",
    title: "Mainnet upgrade",
    text: "The Hegotá upgrade brings quantum-safe transactions to every account. Its scope is being finalised now; core devs are weighing a date between the end of Q1 and mid-2027.",
  },
  {
    status: "In design",
    color: "neutral",
    title: "Quantum-safe validators",
    text: "Validators' signatures get replaced with hash-based ones, already prototyped on a test network. A full proposal for core devs is expected soon.",
  },
];

/** Height animates from 0 to the content's own height (grid rows 0fr → 1fr). */
function Expand({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div className={`grid transition-[grid-template-rows] duration-300 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
      <div className="overflow-hidden">{children}</div>
    </div>
  );
}

export default function PqaiSection() {
  // Collapsed, each card is just its step and status, so the page stays easy to skim.
  // Side by side (md up), clicking any card opens or closes all of them, so a row keeps
  // one height. Stacked on phones, each card opens on its own, so one tap doesn't push
  // a screen of text in. The rest of the note opens with any card.
  const stacked = useMediaQuery("(max-width: 767px)");
  const [open, setOpen] = useState<boolean[]>(STEPS.map(() => false));
  const toggle = (i: number) =>
    setOpen((prev) => (stacked ? prev.map((o, j) => (j === i ? !o : o)) : prev.map(() => !prev[i])));

  return (
    <div className="flex flex-col gap-y-[15px]">
      <div className="flex items-center gap-x-[8px]">
        <SectionTitle icon="gtp-shield" title="Going quantum-safe" titleSize="md" as="h2" />
        <InfoButton label="About this status">
          <span>
            Post-quantum and post-AI security (PQAI) is the Ethereum Foundation&apos;s top priority. This is a summary of
            where it stands, as of {AS_OF}.
          </span>
          <span className="flex flex-col gap-y-[2px]">
            <span>Sources:</span>
            {SOURCES.map((s) => (
              <a key={s.href} href={s.href} target="_blank" rel="noreferrer" className="underline">
                {s.name}
              </a>
            ))}
          </span>
        </InfoButton>
      </div>
      <SectionDescription>Ethereum&apos;s top priority right now. The target: fully quantum-safe by H1 2027.</SectionDescription>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-[15px]">
        {STEPS.map((step, i) => (
          <div
            key={step.title}
            role="button"
            tabIndex={0}
            aria-expanded={open[i]}
            onClick={() => {
              // Selecting text in an open card shouldn't close it.
              if (!window.getSelection()?.isCollapsed) return;
              toggle(i);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggle(i);
              }
            }}
            className="cursor-pointer group"
          >
            {/* gap-y-0: the text's own top padding spaces it, so a closed card has no empty gap.
                Hover only where there's a real pointer: a tap would otherwise leave it lit. */}
            <Card className="!gap-y-0 h-full transition-colors [@media(hover:hover)]:group-hover:bg-color-ui-hover">
              {/* One row with the status at the right; in the four-column row (xl) the cards are
                  too narrow for that, so the status drops below the title. */}
              <div className="flex flex-wrap items-center gap-x-[8px] gap-y-[8px]">
                <span className="numbers-sm text-color-text-primary/70">{i + 1}</span>
                <span className="heading-small-xs min-w-0 xl:flex-1">{step.title}</span>
                <span className="ml-auto shrink-0 xl:order-last xl:basis-full xl:ml-0">
                  <span className="heading-small-xxxs w-fit whitespace-nowrap flex items-center gap-x-[5px] px-[8px] py-[3px] rounded-full bg-color-bg-medium">
                    <span className={`size-[6px] rounded-full ${ACCENT_BG[step.color]}`} />
                    {step.status}
                  </span>
                </span>
                {/* The FAQ's chevron, so the cards read as openable on touch screens too. */}
                <span
                  className={`shrink-0 size-[22px] flex items-center justify-center rounded-full bg-color-bg-medium [@media(hover:hover)]:group-hover:bg-color-ui-active transition-transform duration-300 ${open[i] ? "rotate-90" : ""}`}
                >
                  <GTPIcon icon="gtp-chevronright-monochrome" size="sm" className="!size-[10px]" containerClassName="!size-[10px]" />
                </span>
              </div>
              <Expand open={open[i]}>
                <div className="pt-[10px] text-sm">{step.text}</div>
              </Expand>
            </Card>
          </div>
        ))}
      </div>

      <div className="flex flex-col md:flex-row md:items-center gap-[15px]">
        <div className="flex-1">
          <Callout color="border-color-accent-turquoise">
            <span className="font-semibold">Holding ETH? You don&apos;t need to do anything today.</span>
            <Expand open={open.some(Boolean)}>
              <div className="pt-[5px]">
                There is no known attack that breaks Ethereum. When the easy way to switch is ready, you&apos;ll be able to
                move to a quantum-safe key, and under current plans keep your address.
              </div>
            </Expand>
          </Callout>
        </div>
        {/* self-start: stacked on phones, the button would otherwise stretch to full width. */}
        <div className="self-start md:self-auto">
          <SectionButtonLink href="https://forkcast.org/pqai/" newTab label="Follow the progress on Forkcast" shortLabel="Follow on Forkcast" />
        </div>
      </div>
    </div>
  );
}
