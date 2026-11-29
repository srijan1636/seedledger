"use client";

import { useState } from "react";

const GOAL = 10000;

function rupees(n: number) {
  return "₹" + new Intl.NumberFormat("en-IN").format(n);
}

export default function TicketCard() {
  const [amount, setAmount] = useState(2000);

  const sharePct = (amount * 100) / GOAL;
  const cap = (amount * 3) / 2;

  return (
    <aside className="ticket" aria-label="Live example of backing a campaign">
      <div className="ticket-top">
        <span className="ticket-dot" />
        <span className="ticket-kicker">LIVE EXAMPLE</span>
      </div>

      <h3 className="ticket-title">Rohan&apos;s Storytelling Mic</h3>
      <p className="ticket-sub">
        Goal {rupees(GOAL)} · 10% of earnings for 24 months
      </p>

      <label className="ticket-label" htmlFor="back-amount">
        You back
      </label>
      <div className="ticket-amount">{rupees(amount)}</div>
      <input
        id="back-amount"
        className="ticket-range"
        type="range"
        min={500}
        max={5000}
        step={500}
        value={amount}
        onChange={(e) => setAmount(Number(e.target.value))}
      />

      <div className="ticket-rows">
        <div className="ticket-row">
          <span>Your share of the payout pool</span>
          <strong>{sharePct}%</strong>
        </div>
        <div className="ticket-row">
          <span>Return cap (1.5x)</span>
          <strong>{rupees(cap)}</strong>
        </div>
      </div>

      <div className="ticket-ledger" aria-label="Ledger preview">
        <div className="ledger-line">
          <span>DEBIT Backer Wallet</span>
          <span>{rupees(amount)}</span>
        </div>
        <div className="ledger-line">
          <span>CREDIT Campaign Escrow</span>
          <span>{rupees(amount)}</span>
        </div>
      </div>

      <p className="ticket-note">Simulated money. Drag the slider.</p>
    </aside>
  );
}
