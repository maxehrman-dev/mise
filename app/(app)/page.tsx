import { redirect } from "next/navigation";

// The weekly brief replaces this redirect in Stage 3.
export default function Home() {
  redirect("/connections");
}
