import { Suspense } from "react";
import { Inflatable } from "@/components/ploy";
import { Logo } from "../app-header";
import { LoginForm } from "./login-form";

async function Login({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { next } = await searchParams;
  const store = typeof next === "string" ? new URLSearchParams(next.split("?")[1]).get("url") : null;
  return (
    <>
      <div className="space-y-2">
        <h1 className="display text-5xl">{store ? `Sign in to create ads for ${store}` : "Sign in"}</h1>
        <p className="text-subtle">Your brand kits, campaigns and ads are saved to your account.</p>
      </div>
      <LoginForm next={typeof next === "string" ? next : "/"} />
    </>
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <div className="grid place-items-center p-6">
        <div className="w-full max-w-sm space-y-8">
          <Logo />
          <Suspense>
            <Login searchParams={searchParams} />
          </Suspense>
          <p className="text-xs text-subtle">A take-home concept for Ploy, not an official Ploy product.</p>
        </div>
      </div>
      <div className="m-3 hidden flex-col items-center justify-center gap-10 rounded-3xl bg-pop p-10 lg:flex">
        <Inflatable color="yellow" className="w-3/5 max-w-sm" />
        <p className="display text-center text-6xl xl:text-7xl">One URL in.
          <br />
          Three ads out.</p>
      </div>
    </main>
  );
}
