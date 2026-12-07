import { Suspense } from "react";
import { Logo } from "../app-header";
import { LoginForm } from "./login-form";

async function Login({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { next } = await searchParams;
  const store = typeof next === "string" ? new URLSearchParams(next.split("?")[1]).get("url") : null;
  return (
    <>
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{store ? `Sign in to create ads for ${store}` : "Sign in"}</h1>
        <p className="text-subtle">Your brand kits, campaigns and ads are saved to your account.</p>
      </div>
      <LoginForm next={typeof next === "string" ? next : "/"} />
    </>
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm space-y-8">
        <Logo />
        <Suspense>
          <Login searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
