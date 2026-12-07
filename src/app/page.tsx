import { Suspense } from "react";
import { Inflatable, PloyFooter } from "@/components/ploy";
import { StoreForm } from "@/features/research/store-form";
import { AppHeader } from "./app-header";

const EXAMPLES = [
  { label: "Loopy", url: "loopycases.com" },
  { label: "Allbirds", url: "allbirds.com" },
  { label: "Death Wish Coffee", url: "deathwishcoffee.com" },
];

/** Real ads this app made while testing, exported as-is. */
const SHOWCASE: { src: string; alt: string }[] = [];

/** After sign-in the visitor comes back with ?url= and research continues. */
async function Start({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { url } = await searchParams;
  return <StoreForm initialUrl={typeof url === "string" ? url : undefined} examples={EXAMPLES} />;
}

const STEPS = [
  { color: "pink", title: "Discover", text: "Ploy reads your store: logo, colors, fonts, voice, offers and every product." },
  { color: "yellow", title: "Create", text: "Three angles, three ads, built on your real product photos with scenes painted around them." },
  { color: "blue", title: "Refine", text: "Say what to change or move things by hand. Approve and download when it's right." },
] as const;

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-6xl flex-col items-center px-6 pt-16 text-center">
        <p className="badge relative z-10">Your AI creative director</p>
        <h1 className="display relative isolate mt-8 text-[clamp(3.5rem,10vw,8.5rem)]">
          <Inflatable color="green" className="absolute top-1/2 left-[58%] -z-10 w-[min(36vw,22rem)] -translate-x-1/2 -translate-y-1/2" />
          Your store is live.
          <br />
          Your ads aren&apos;t.
        </h1>
        <p className="relative z-10 mt-8 max-w-md text-lg text-subtle">Ploy Ads reads your store and turns your real product photos into on-brand ads, in minutes.</p>
        <Suspense fallback={<StoreForm examples={EXAMPLES} />}>
          <Start searchParams={searchParams} />
        </Suspense>
        {SHOWCASE.length > 0 && (
          <div className="mt-20 flex items-end justify-center gap-6">
            {SHOWCASE.map((ad, i) => (
              <img
                key={ad.src}
                src={ad.src}
                alt={ad.alt}
                width={216}
                height={384}
                className={`w-40 rounded-2xl border border-line shadow-xl sm:w-52 ${i === 1 ? "-translate-y-6" : ""}`}
              />
            ))}
          </div>
        )}
        <ol className="mt-24 grid w-full rounded-2xl bg-card p-2 text-left sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className={`p-5 ${i ? "border-line sm:border-l" : ""}`}>
              <Inflatable color={s.color} className="h-10 w-auto" />
              <h2 className="mt-10 text-xl font-semibold">{s.title}</h2>
              <p className="mt-2 text-subtle">{s.text}</p>
            </li>
          ))}
        </ol>
      </main>
      <PloyFooter />
    </>
  );
}
