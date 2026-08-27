import { redirect } from "next/navigation";

// Bare domain hit ("/") is always a guest — scanning the QR or clicking a
// link the restaurant hands out. Staff never discover /floor by browsing;
// they bookmark it directly (it's PIN-gated on load regardless). No public
// page should list the admin route.
export default function Home() {
  redirect("/join");
}
