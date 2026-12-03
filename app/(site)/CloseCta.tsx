import { EarlyAccess } from "./EarlyAccess";

/** The early access form at the end of each topic page. The bar's "Get early access" jumps here. */
export function CloseCta({ id }: { id: string }) {
  return (
    <section className="landing-section landing-close" id="join" aria-labelledby={`${id}-close-h`}>
      <div className="landing-inner stack-md close-inner">
        <h2 id={`${id}-close-h`} className="landing-h2">Get early access</h2>
        <p>We are opening Mise to a small group of businesses first. Leave your email and we will write when your spot opens.</p>
        <EarlyAccess id={`${id}-close`} tone="secondary" />
      </div>
    </section>
  );
}
