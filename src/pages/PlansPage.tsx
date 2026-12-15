import { Page, useTitle } from "../components/Shell";
import { CALL_URL, PLANS, SETUP_NOTE } from "../plans";

export function PlansPage() {
  useTitle("Plans");

  return (
    <Page>
      <p className="kicker">Plans</p>
      <h1 className="page-title">Plans</h1>
      <hr className="gold-rule" />
      <div className="plan-list">
        {PLANS.map((plan) => (
          <article className="plan" key={plan.name}>
            <h2>{plan.name}</h2>
            <p className="plan-price">{plan.price}</p>
            <p>{plan.detail}</p>
            <a className="btn btn-gold" href={CALL_URL} target="_blank" rel="noopener noreferrer">
              Book a call
            </a>
          </article>
        ))}
      </div>
      <p className="plan-note">{SETUP_NOTE}</p>
    </Page>
  );
}
