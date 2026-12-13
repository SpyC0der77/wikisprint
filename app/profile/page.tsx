import type { Metadata } from "next";
import { ProfileView } from "@/components/profile-view";

export const metadata: Metadata = { title: "profile" };

export default function Page() {
  return <ProfileView />;
}
