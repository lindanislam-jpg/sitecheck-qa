export const CALL_URL = "https://calendly.com/lindanislam/free-20-minute-call";

export const PLANS = [
  {
    name: "Pilot",
    price: "€1,500 one-off",
    detail: "One report type set up on your forms, 30 days' use.",
  },
  {
    name: "Team",
    price: "€450/month",
    detail: "One site, up to 15 users, your checklists and PDFs, NCR register.",
  },
  {
    name: "Projects",
    price: "€950/month",
    detail: "Multiple sites, unlimited forms, client sign-off login, databook/turnover pack export.",
  },
  {
    name: "Enterprise",
    price: "custom quote",
    detail: "Company single sign-on, links to your systems, dedicated setup.",
  },
] as const;

export const SETUP_NOTE = "Full setup on your own forms: €4,500 one-off.";
