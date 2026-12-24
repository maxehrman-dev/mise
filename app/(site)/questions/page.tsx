import type { Metadata } from "next";
import { env } from "@/env";
import { CloseCta } from "../CloseCta";
import { FAQ } from "../content";

export const metadata: Metadata = { title: "Questions", description: "What Mise works with, what it reads, what it never does, and what happens to your data." };

export default function Questions() {
  const faq = env().DEMO_MODE ? FAQ : FAQ.filter(([q]) => q !== "What is the sandbox?");
  return (
    <>
      <section className="landing-section" aria-labelledby="faq-h">
        <div className="landing-inner stack-xl">
          <h1 id="faq-h" className="landing-h1">Questions</h1>
          <dl className="qa">
            {faq.map(([q, a]) => (
              <div key={q}>
                <dt>{q}</dt>
                <dd>{a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <CloseCta id="faq" />
    </>
  );
}
