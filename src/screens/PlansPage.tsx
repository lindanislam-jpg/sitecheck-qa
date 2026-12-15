import { Page, useTitle } from "../components/Shell";
import { OFFER } from "../plans";

export function PlansPage() {
  useTitle("Slam Witness");

  return (
    <Page>
      <p className="kicker">Slam Witness</p>
      <h1 className="page-title">{OFFER.title}</h1>
      <p className="lede">{OFFER.detail}</p>
      <hr className="gold-rule" />
      <a className="btn btn-gold" href="/signup">Pay now</a>
      <p className="plan-note"><a className="text-link" href="https://slamai.ie">Contact us</a></p>
    </Page>
  );
}
