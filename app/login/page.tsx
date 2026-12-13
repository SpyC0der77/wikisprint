import type { Metadata } from "next";
import { LoginView } from "@/components/login-view";

export const metadata: Metadata = { title: "sign in" };

export default function Page() {
  return <LoginView />;
}
