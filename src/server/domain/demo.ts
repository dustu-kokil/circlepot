export const demoMembers = [
  { id: "an", name: "An Nguyen", initials: "AN", role: "Organizer", color: "green" },
  { id: "linh", name: "Linh Tran", initials: "LT", role: "Member", color: "orange" },
  { id: "minh", name: "Minh Pham", initials: "MP", role: "Member", color: "blue" },
] as const;

export type MemberId = (typeof demoMembers)[number]["id"];
export type Vote = "approve" | "reject";
export type RoundStatus = "collecting" | "voting" | "approved" | "declined" | "paid";
export type PayoutStep = "approved" | "signed" | "confirmed" | "verified" | "completed";

export const demoTerms = {
  title: "Mekong Savings Circle",
  contribution: "200000000",
  approvalsRequired: 2,
  payoutOrder: ["linh", "an", "minh"] as readonly MemberId[],
};

export const payoutSteps: readonly { id: PayoutStep; label: string }[] = [
  { id: "approved", label: "Approved by members" },
  { id: "signed", label: "Signing simulated" },
  { id: "confirmed", label: "Stellar confirmation simulated" },
  { id: "verified", label: "Gaian verification simulated" },
  { id: "completed", label: "Simulated payout completed" },
];

const settlementSteps: readonly PayoutStep[] = ["signed", "confirmed", "verified", "completed"];
const stroopsPerUsdc = 10_000_000n;

export type DemoRound = {
  number: number;
  recipient: MemberId;
  dueAt: string;
  status: RoundStatus;
  contributions: Partial<Record<MemberId, string>>;
  votes: Partial<Record<MemberId, Vote>>;
  payoutSteps: PayoutStep[];
};

export type DemoEvent = {
  id: number;
  round: number;
  type: "opened" | "contributed" | "proposal" | "voted" | "approved" | "declined" | "paid";
  at: string;
  member?: MemberId;
  decision?: Vote;
  amount?: string;
};

export type DemoState = { rounds: DemoRound[]; events: DemoEvent[] };
export type DemoSnapshot = DemoState & { auditId: string };
export type DemoCommand =
  | { type: "contribute"; member: MemberId; round: number }
  | { type: "vote"; member: MemberId; round: number; decision: Vote }
  | { type: "advancePayout"; member: MemberId; round: number };

export class DemoConflict extends Error {}

export function isMemberId(value: unknown): value is MemberId {
  return demoMembers.some((member) => member.id === value);
}

export function parseDemoCommand(value: unknown): DemoCommand | null {
  if (typeof value !== "object" || value === null) return null;
  const { type, member, round, decision } = value as Record<string, unknown>;
  if (!isMemberId(member) || typeof round !== "number" || !Number.isSafeInteger(round) || round < 1) return null;
  if (type === "contribute" || type === "advancePayout") return { type, member, round };
  if (type === "vote" && (decision === "approve" || decision === "reject")) return { type, member, round, decision };
  return null;
}

export function formatUsdc(stroops: string) {
  const amount = BigInt(stroops);
  const fractional = (amount % stroopsPerUsdc).toString().padStart(7, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${amount / stroopsPerUsdc}.${fractional}`;
}

export function roundPot(round: DemoRound) {
  return Object.values(round.contributions).reduce((sum, amount) => sum + BigInt(amount), 0n).toString();
}

export const targetPot = (BigInt(demoTerms.contribution) * BigInt(demoMembers.length)).toString();

export function demoPayoutQuote(amount: string) {
  const fee = 5_000_000n;
  const gross = BigInt(amount);
  const estimate = ((gross > fee ? gross - fee : 0n) * 25_000n) / stroopsPerUsdc;
  return { fee: fee.toString(), estimate, minimum: (estimate * 98n) / 100n };
}

function record(state: DemoState, round: number, at: string, event: Omit<DemoEvent, "id" | "at" | "round">) {
  state.events.push({ id: state.events.length + 1, round, at, ...event });
}

function openRound(state: DemoState, index: number, at: string) {
  const dueAt = new Date(at);
  dueAt.setUTCDate(dueAt.getUTCDate() + 7);
  state.rounds.push({
    number: index + 1,
    recipient: demoTerms.payoutOrder[index],
    dueAt: dueAt.toISOString(),
    status: "collecting",
    contributions: {},
    votes: {},
    payoutSteps: [],
  });
  record(state, index + 1, at, { type: "opened" });
}

export function createDemo(at: string): DemoState {
  const state: DemoState = { rounds: [], events: [] };
  openRound(state, 0, at);
  return applyDemoCommand(state, { type: "contribute", member: "an", round: 1 }, at);
}

export function applyDemoCommand(previous: DemoState, command: DemoCommand, at: string): DemoState {
  const state = structuredClone(previous);
  const round = state.rounds.at(-1);
  if (command.type === "advancePayout" && command.member === demoMembers[0].id &&
      state.rounds.some((entry) => entry.number === command.round && entry.status === "paid")) {
    return previous;
  }
  if (!round || round.number !== command.round) {
    throw new DemoConflict("This round has changed. Review the current round and try again.");
  }

  if (command.type === "contribute") {
    if (round.contributions[command.member]) return previous;
    if (round.status !== "collecting") throw new DemoConflict("This round has closed for contributions.");
    round.contributions[command.member] = demoTerms.contribution;
    record(state, round.number, at, { type: "contributed", member: command.member, amount: demoTerms.contribution });
    if (Object.keys(round.contributions).length === demoMembers.length) {
      round.status = "voting";
      record(state, round.number, at, { type: "proposal", amount: roundPot(round) });
    }
  } else if (command.type === "vote") {
    const existing = round.votes[command.member];
    if (existing === command.decision) return previous;
    if (existing || round.status !== "voting") throw new DemoConflict("This member can no longer vote on the proposal.");
    round.votes[command.member] = command.decision;
    record(state, round.number, at, { type: "voted", member: command.member, decision: command.decision });
    const votes = Object.values(round.votes);
    const approvals = votes.filter((vote) => vote === "approve").length;
    if (approvals >= demoTerms.approvalsRequired) {
      round.status = "approved";
      round.payoutSteps.push("approved");
      record(state, round.number, at, { type: "approved" });
    } else if (approvals + demoMembers.length - votes.length < demoTerms.approvalsRequired) {
      round.status = "declined";
      record(state, round.number, at, { type: "declined" });
    }
  } else {
    if (command.member !== demoMembers[0].id || round.status !== "approved") {
      throw new DemoConflict("Only the demo organizer can advance an approved payout.");
    }
    round.payoutSteps.push(...settlementSteps);
    round.status = "paid";
    record(state, round.number, at, { type: "paid", member: round.recipient, amount: roundPot(round) });
    if (round.number < demoTerms.payoutOrder.length) openRound(state, round.number, at);
  }

  return state;
}

export function describeEvent(event: DemoEvent, publicView = false): string {
  const member = demoMembers.find((entry) => entry.id === event.member);
  const name = publicView && member ? `Member ${demoTerms.payoutOrder.indexOf(member.id) + 1}` : member?.name;
  switch (event.type) {
    case "opened": return `Round ${event.round} opened`;
    case "contributed": return `${name} contributed ${formatUsdc(event.amount!)} USDC`;
    case "proposal": return "Pot funded and payout proposed";
    case "voted": return `${name} ${event.decision === "approve" ? "approved" : "rejected"} the payout`;
    case "approved": return "Approval threshold reached";
    case "declined": return "Payout proposal declined";
    case "paid": return `Simulated payout of ${formatUsdc(event.amount!)} USDC to ${name}`;
  }
}
