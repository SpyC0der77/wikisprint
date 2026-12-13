"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { signIn, signUp, useSession } from "@/lib/account";

function AccountForm({ kind }: { kind: "sign in" | "create account" }) {
  const creating = kind === "create account";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  async function submit(form: FormData) {
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const password = String(form.get("password"));
    setBusy(true);
    setMessage(null);
    try {
      if (creating) {
        const { error, confirm } = await signUp(value("name"), value("email"), password);
        if (error) setMessage({ text: error, failed: true });
        else if (confirm) setMessage({ text: "Check your email and follow the link to finish.", failed: false });
      } else {
        const error = await signIn(value("email"), password);
        if (error) setMessage({ text: error, failed: true });
      }
    } catch {
      setMessage({ text: "Can't reach the account server right now. Your runs are still saved in this browser.", failed: true });
    }
    setBusy(false);
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(new FormData(event.currentTarget));
      }}
    >
      <h2 className="text-sub">{kind}</h2>
      {creating && <input className="field" name="name" aria-label="Name" placeholder="name" required maxLength={24} autoComplete="nickname" />}
      <input className="field" name="email" type="email" aria-label="Email" placeholder="email" required autoComplete="email" />
      <input
        className="field"
        name="password"
        type="password"
        aria-label="Password"
        placeholder="password"
        required
        minLength={creating ? 8 : undefined}
        autoComplete={creating ? "new-password" : "current-password"}
      />
      <button className="btn" disabled={busy}>
        {kind}
      </button>
      {message && (
        <p role="alert" className={`text-sm ${message.failed ? "text-error" : ""}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}

export function LoginView() {
  const router = useRouter();
  const { account } = useSession();

  useEffect(() => {
    if (account) router.replace("/profile");
  }, [account, router]);

  return (
    <div className="m-auto w-full max-w-3xl py-8">
      <h1 className="text-center text-2xl">keep your runs on every device</h1>
      <p className="mx-auto mt-2 mb-10 max-w-prose text-center text-sub">
        You don&apos;t need an account to play. With one, your history and settings follow you, and the runs already in this browser move into it.
      </p>
      <div className="grid items-start gap-8 sm:grid-cols-2 sm:gap-12">
        <AccountForm kind="create account" />
        <AccountForm kind="sign in" />
      </div>
    </div>
  );
}
