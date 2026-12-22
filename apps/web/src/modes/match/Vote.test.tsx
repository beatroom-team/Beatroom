import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Vote, type VoteProps } from "./Vote";

afterEach(() => {
  vi.useRealTimers();
});

function renderVote(props: Partial<VoteProps> = {}) {
  const onVote = vi.fn();
  render(
    <Vote
      players={{ A: ["Ana"], B: ["Ben", "Cem"] }}
      votes={{ A: 0, B: 0 }}
      endsAt={30_000}
      now={() => 0}
      canVote
      myVote={null}
      onVote={onVote}
      {...props}
    />,
  );
  return onVote;
}

describe("Vote", () => {
  it("gives spectators a big button per side and the countdown", () => {
    const onVote = renderVote();
    expect(screen.getByRole("timer", { name: "Voting" })).toHaveTextContent("0:30");
    expect(screen.getByRole("img", { name: "No votes yet" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Vote for side B/ }));
    expect(onVote).toHaveBeenCalledWith("B");
    expect(screen.getByRole("button", { name: /^Vote for side B/ })).toHaveTextContent("Ben & Cem");
  });

  it("disables both sides after voting and marks the choice", () => {
    renderVote({ myVote: "A", votes: { A: 3, B: 1 } });
    expect(screen.getByRole("button", { name: /^Vote for side A/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /^Vote for side A/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Vote for side B/ })).toBeDisabled();
    expect(
      screen.getByRole("img", { name: "Side A 3, side B 1 (75% to 25%)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("4 votes")).toBeInTheDocument();
  });

  it("keeps focus in the vote when the buttons lock (#61)", () => {
    const vote = (myVote: "B" | null) => (
      <Vote
        players={{ A: ["Ana"], B: ["Ben"] }}
        votes={{ A: 0, B: myVote ? 1 : 0 }}
        endsAt={30_000}
        now={() => 0}
        canVote
        myVote={myVote}
        onVote={vi.fn()}
      />
    );
    const { rerender } = render(vote(null));
    screen.getByRole("button", { name: /^Vote for side B/ }).focus();
    rerender(vote("B"));
    expect(screen.getByRole("region", { name: "Vote" })).toHaveFocus();
  });

  it("closes the buttons at time up", () => {
    vi.useFakeTimers();
    const start = Date.now();
    renderVote({ endsAt: start + 1000, now: Date.now });
    expect(screen.getByRole("button", { name: /^Vote for side A/ })).toBeEnabled();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole("button", { name: /^Vote for side A/ })).toBeDisabled();
    expect(screen.getByText("Voting has closed.")).toBeInTheDocument();
  });

  it("shows players the tally without buttons", () => {
    renderVote({ canVote: false, votes: { A: 1, B: 2 } });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/Spectators are voting/)).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Side A 1, side B 2 (33% to 67%)" }),
    ).toBeInTheDocument();
  });

  it("names teams in Team Battle", () => {
    renderVote({ mode: "team", myVote: "B", votes: { A: 1, B: 1 } });
    expect(screen.getByRole("button", { name: /^Vote for team B/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("You voted for team B. Thanks!")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^Team A 1, team B 1/ })).toBeInTheDocument();
  });
});
