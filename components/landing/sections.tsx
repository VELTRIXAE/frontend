import Link from "next/link";
import { ArrowUpRight, Plus } from "lucide-react";
import { Guilloche } from "@/components/ui/guilloche";
import { exampleReceipt as receipt } from "@/lib/example-receipt";
import { exampleSwapReceiptPath } from "@/lib/swap-receipt-links";

const steps = [
  {
    title: "Connect",
    copy: "Connect Freighter and confirm you are on Stellar Testnet. Your keys never leave the wallet.",
    lines: [["Network", "Stellar Testnet"], ["Wallet", "Freighter"]],
  },
  {
    title: "Review",
    copy: "Choose two tokens and read the whole trade before you agree to it: what you pay, the least you accept, and when the offer ends.",
    lines: [["You pay", `${receipt.input} ${receipt.inputCode}`], ["Minimum received", `${receipt.minimumOut} ${receipt.outputCode}`], ["Signed deadline", receipt.deadline]],
  },
  {
    title: "Authorize",
    copy: "Contract swaps are simulated before your wallet opens. You approve there, and nowhere else.",
    lines: [["Network fee limit", `${receipt.feeLimit} XLM`], ["Signature", "In your wallet"]],
  },
  {
    title: "Keep the receipt",
    copy: "Send the link to anyone. They can compare what you signed with what settled, with no wallet and no account.",
    lines: [["You received", `${receipt.settledOut} ${receipt.outputCode}`], ["Network fee charged", `${receipt.feeCharged} XLM`], ["Ledger", receipt.ledger], ["Transaction hash", receipt.hash]],
  },
];

export function HowItWorks() {
  return <section className="steps-section" id="how-it-works" aria-labelledby="steps-title">
    <div className="container">
      <h2 id="steps-title">One swap, printed line by line.</h2>
      <ol className="steps">
        {steps.map(({ title, copy, lines }) => <li className="step" key={title}>
          <div className="step-copy"><h3>{title}</h3><p>{copy}</p></div>
          <dl className="step-paper">{lines.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </li>)}
      </ol>
      <p className="steps-source">Values from <Link href={exampleSwapReceiptPath}>a confirmed Testnet swap</Link>.</p>
    </div>
  </section>;
}

const features = [
  { href: "/app/swap", title: "Swap", copy: "Live Testnet quotes, the route behind each one, and a limit you set." },
  { href: "/app/pools", title: "Pools", copy: "Reserves and fees read from factory-verified pools." },
  { href: "/app/portfolio", title: "Portfolio", copy: "Balances straight from Stellar. Assets without a price are left out of the total, never guessed." },
  { href: "/app/transactions", title: "Receipts", copy: "Look up any supported swap by its transaction hash." },
];

export function Features() {
  return <section className="features" id="features" aria-labelledby="features-title">
    <div className="container">
      <h2 id="features-title">What you can do today</h2>
      <ul>{features.map(({ href, title, copy }) => <li key={href}>
        <Link href={href}><b>{title}</b><span>{copy}</span><ArrowUpRight aria-hidden="true" /></Link>
      </li>)}</ul>
    </div>
  </section>;
}

const guarantees = [
  { title: "Never asks for your keys", copy: "No private key, no recovery phrase. Signing happens inside your Stellar wallet." },
  { title: "Never holds your funds", copy: "VELTRIXAE is an interface. Your assets stay in your own account until you sign." },
  { title: "Never invents a price", copy: "When the quote service is down, you see that it is down. No number is made up to fill the gap." },
];

export function Security() {
  return <section className="security" id="security" aria-labelledby="security-title">
    <Guilloche className="security-rosette" opacity={0.42} />
    <div className="container">
      <h2 id="security-title">Three things VELTRIXAE never does.</h2>
      <ul>{guarantees.map(({ title, copy }) => <li key={title}><h3>{title}</h3><p>{copy}</p></li>)}</ul>
    </div>
  </section>;
}

const faq = [
  ["Is VELTRIXAE live on Mainnet?", "No. Testnet is the default and Mainnet stays disabled unless it is explicitly enabled with verified production configuration."],
  ["Does VELTRIXAE hold my funds?", "No. VELTRIXAE is a non-custodial interface. Your wallet handles keys and transaction authorization."],
  ["Where do quotes come from?", "From Stellar DEX paths and the VELTRIXAE aggregator API, depending on the pair. If a source is unavailable, no result is fabricated."],
  ["Which wallets are supported?", "Freighter is directly supported. More Stellar wallets can be added later."],
  ["What happens if a swap misses my minimum?", "It fails and nothing is swapped. Stellar still charges the small network fee."],
];

export function FAQ() {
  return <section className="faq" id="faq" aria-labelledby="faq-title">
    <div className="container faq-layout">
      <h2 id="faq-title">Questions people ask first</h2>
      <div className="faq-list">{faq.map(([question, answer]) => <details key={question}><summary>{question}<Plus aria-hidden="true" /></summary><p>{answer}</p></details>)}</div>
    </div>
  </section>;
}
