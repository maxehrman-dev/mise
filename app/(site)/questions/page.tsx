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
        <div className="landing-inner faq-grid">
          <h1 id="faq-h" className="landing-h1">Questions</h1>
          <div className="group">
            {faq.map(([q, a], i) => (
              <details key={q} className="faq" open={i === 0}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <CloseCta id="faq" />
    </>
  );
}
