"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatPaise } from "@/lib/money";

type MilestoneInput = { title: string; amount: string };

export default function NewCampaignForm() {
  const router = useRouter();
  const inFlight = useRef(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [goal, setGoal] = useState("10000");
  const [days, setDays] = useState("14");
  const [sharePercent, setSharePercent] = useState("10");
  const [capPercent, setCapPercent] = useState("150");
  const [shareMonths, setShareMonths] = useState("24");
  const [milestones, setMilestones] = useState<MilestoneInput[]>([
    { title: "Buy the equipment", amount: "4000" },
    { title: "Publish the first 5 videos", amount: "6000" },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const goalNum = Number(goal);
  const total = milestones.reduce((sum, m) => sum + (Number(m.amount) || 0), 0);
  const matches = Number.isInteger(goalNum) && goalNum > 0 && total === goalNum;

  function setMilestone(index: number, patch: Partial<MilestoneInput>) {
    setMilestones(
      milestones.map((m, i) => (i === index ? { ...m, ...patch } : m)),
    );
  }

  function addMilestone() {
    if (milestones.length < 5) {
      setMilestones([...milestones, { title: "", amount: "" }]);
    }
  }

  function removeMilestone(index: number) {
    if (milestones.length > 1) {
      setMilestones(milestones.filter((_, i) => i !== index));
    }
  }

  function autoSplit() {
    const g = Math.floor(goalNum);
    const n = milestones.length;
    if (!Number.isInteger(g) || g <= 0) return;
    const base = Math.floor(g / n);
    setMilestones(
      milestones.map((m, i) => ({
        ...m,
        amount: String(i === n - 1 ? g - base * (n - 1) : base),
      })),
    );
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    setError("");

    if (!matches) {
      setError("The milestone amounts must add up to the goal");
      return;
    }

    const payload = {
      title,
      description,
      goalRupees: goalNum,
      days: Number(days),
      sharePercent: Number(sharePercent),
      capPercent: Number(capPercent),
      shareMonths: Number(shareMonths),
      milestones: milestones.map((m) => ({
        title: m.title,
        amountRupees: Number(m.amount),
      })),
    };

    inFlight.current = true;
    setBusy(true);
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not create the campaign");
        return;
      }
      router.push(`/campaigns/${data.id}`);
    } catch {
      setError("Network problem. Please try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="form-card" onSubmit={submit}>
      <label className="field">
        <span>Campaign title</span>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="A good microphone for my storytelling channel"
          minLength={3}
          maxLength={80}
          required
        />
      </label>

      <label className="field">
        <span>What is it for?</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Tell backers who you are and what the money will be used for"
          minLength={10}
          maxLength={1000}
          required
        />
      </label>

      <div className="form-row">
        <label className="field">
          <span>Goal (₹)</span>
          <input
            type="number"
            min={1000}
            max={500000}
            step={1}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Raise it within</span>
          <select value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="1">1 day (good for demos)</option>
            <option value="3">3 days</option>
            <option value="7">7 days</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
            <option value="60">60 days</option>
          </select>
        </label>
      </div>

      <div className="form-row">
        <label className="field">
          <span>Share of your earnings (%)</span>
          <input
            type="number"
            min={1}
            max={50}
            step={1}
            value={sharePercent}
            onChange={(e) => setSharePercent(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Backers stop at</span>
          <select
            value={capPercent}
            onChange={(e) => setCapPercent(e.target.value)}
          >
            <option value="120">1.2x their money</option>
            <option value="150">1.5x their money</option>
            <option value="200">2x their money</option>
            <option value="300">3x their money</option>
          </select>
        </label>
      </div>

      <label className="field">
        <span>Share earnings for</span>
        <select
          value={shareMonths}
          onChange={(e) => setShareMonths(e.target.value)}
        >
          <option value="6">6 months</option>
          <option value="12">12 months</option>
          <option value="24">24 months</option>
          <option value="36">36 months</option>
        </select>
      </label>

      <div>
        <div className="field">
          <span>Milestones (money is released as you prove each one)</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {milestones.map((m, i) => (
            <div key={i} className="ms-edit">
              <input
                type="text"
                value={m.title}
                onChange={(e) => setMilestone(i, { title: e.target.value })}
                placeholder={`Milestone ${i + 1}`}
                maxLength={80}
                required
              />
              <input
                type="number"
                min={1}
                step={1}
                value={m.amount}
                onChange={(e) => setMilestone(i, { amount: e.target.value })}
                placeholder="₹"
                required
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => removeMilestone(i)}
                disabled={milestones.length === 1}
              >
                Remove
              </button>
            </div>
          ))}
        </div>

        <div className="form-actions" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={addMilestone}
            disabled={milestones.length >= 5}
          >
            Add milestone
          </button>
          <button type="button" className="btn btn-sm" onClick={autoSplit}>
            Split the goal evenly
          </button>
        </div>

        <p
          className={`total-line ${matches ? "total-ok" : "total-bad"}`}
          style={{ marginTop: 12 }}
        >
          <span>
            Milestones add up to {formatPaise(total * 100)} of{" "}
            {formatPaise((Number.isFinite(goalNum) ? goalNum : 0) * 100)}
          </span>
          <span>{matches ? "Matches the goal" : "Must match the goal"}</span>
        </p>
      </div>

      {error && <p className="error-text">{error}</p>}

      <button
        type="submit"
        className="btn btn-primary auth-submit"
        disabled={busy}
      >
        {busy ? "Creating..." : "Create campaign"}
      </button>
      <p className="hint">
        Simulated money only. The campaign opens straight away, and backers are
        refunded automatically if the goal is not reached by the deadline.
      </p>
    </form>
  );
}
