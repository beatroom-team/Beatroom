import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TrackControlsPanel } from "./TrackControls";
import type { TrackMix } from "./mix";

const TRACKS: TrackMix[] = [
  {
    id: "kick",
    volume: -6,
    muted: false,
    effects: { filterFreq: 18_000, reverbWet: 0.2, delayWet: 0 },
  },
  {
    id: "snare",
    volume: 0,
    muted: true,
    effects: { filterFreq: 1200, reverbWet: 0.5, delayWet: 0.25 },
  },
];

function setup(readOnly = false) {
  const onChange = vi.fn();
  render(<TrackControlsPanel tracks={TRACKS} onChange={onChange} readOnly={readOnly} />);
  const strip = (name: string) => within(screen.getByRole("group", { name }));
  return { onChange, strip };
}

describe("TrackControlsPanel", () => {
  it("renders one labelled strip per track with current values", () => {
    const { strip } = setup();
    expect(screen.getAllByRole("group")).toHaveLength(2);

    expect(strip("Kick").getByRole("slider", { name: "Volume" })).toHaveValue("-6");
    expect(strip("Kick").getByRole("slider", { name: "Volume" })).toHaveAttribute(
      "aria-valuetext",
      "−6 dB",
    );
    expect(strip("Snare").getByRole("button", { name: "Mute" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(strip("Snare").getByRole("slider", { name: "Filter" })).toHaveAttribute(
      "aria-valuetext",
      "1.2 kHz",
    );
    expect(strip("Snare").getByRole("slider", { name: "Delay" })).toHaveAttribute(
      "aria-valuetext",
      "25%",
    );
  });

  it("sends set-track-shaped patches", () => {
    const { onChange, strip } = setup();

    fireEvent.click(strip("Kick").getByRole("button", { name: "Mute" }));
    expect(onChange).toHaveBeenLastCalledWith("kick", { muted: true });

    fireEvent.change(strip("Kick").getByRole("slider", { name: "Volume" }), {
      target: { value: "-12" },
    });
    expect(onChange).toHaveBeenLastCalledWith("kick", { volume: -12 });

    fireEvent.keyDown(strip("Snare").getByRole("slider", { name: "Reverb" }), { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith("snare", { effects: { reverbWet: 0.51 } });

    fireEvent.keyDown(strip("Kick").getByRole("slider", { name: "Filter" }), { key: "Home" });
    expect(onChange).toHaveBeenLastCalledWith("kick", { effects: { filterFreq: 80 } });
  });

  it("disables every control when read-only", () => {
    const { onChange, strip } = setup(true);
    expect(strip("Kick").getByRole("button", { name: "Mute" })).toBeDisabled();
    expect(strip("Kick").getByRole("slider", { name: "Volume" })).toBeDisabled();

    fireEvent.keyDown(strip("Kick").getByRole("slider", { name: "Delay" }), { key: "ArrowUp" });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("TrackControlsPanel parts (studio dock)", () => {
  it("shows only mute and volume for the mixer", () => {
    render(<TrackControlsPanel tracks={TRACKS} onChange={vi.fn()} parts="mix" />);
    const kick = within(screen.getByRole("group", { name: "Kick" }));
    expect(kick.getByRole("button", { name: "Mute" })).toBeInTheDocument();
    expect(kick.getByRole("slider", { name: "Volume" })).toBeInTheDocument();
    expect(kick.queryByRole("slider", { name: "Filter" })).not.toBeInTheDocument();
  });

  it("shows only the effects knobs for effects", () => {
    render(<TrackControlsPanel tracks={TRACKS} onChange={vi.fn()} parts="fx" />);
    const kick = within(screen.getByRole("group", { name: "Kick" }));
    expect(kick.queryByRole("button", { name: "Mute" })).not.toBeInTheDocument();
    expect(kick.queryByRole("slider", { name: "Volume" })).not.toBeInTheDocument();
    for (const name of ["Filter", "Reverb", "Delay"]) {
      expect(kick.getByRole("slider", { name })).toBeInTheDocument();
    }
  });
});
