import { memo } from "react";
import { Knob } from "../ui/Knob";
import { Slider } from "../ui/Slider";
import { cx } from "../ui/cx";
import {
  VOLUME_MAX_DB,
  VOLUME_MIN_DB,
  formatDb,
  formatHz,
  formatPercent,
  freqToNorm,
  normToFreq,
  type TrackMix,
  type TrackPatch,
} from "./mix";

/** Which controls a strip shows: everything, the level (mute, volume) or the effects knobs. */
export type TrackControlsParts = "all" | "mix" | "fx";

export interface TrackControlsProps {
  track: TrackMix;
  name: string;
  /** Owner color (Chaos), shown as a stripe. */
  color?: string;
  /** Pass a stable function; it receives a `set-track`-shaped patch. */
  onChange: (trackId: string, patch: TrackPatch) => void;
  readOnly?: boolean;
  parts?: TrackControlsParts;
}

/** One track's mixer strip: mute, volume (dB) and filter/reverb/delay knobs. */
export const TrackControls = memo(function TrackControls({
  track,
  name,
  color,
  onChange,
  readOnly = false,
  parts = "all",
}: TrackControlsProps) {
  const { id, volume, muted, effects } = track;
  const showMix = parts !== "fx";
  const showFx = parts !== "mix";

  return (
    <div
      role="group"
      aria-label={name}
      className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-control bg-surface-800 py-3 pr-4 pl-3"
      style={color ? { boxShadow: `inset 3px 0 0 ${color}` } : undefined}
    >
      <span className="w-16 truncate text-sm font-medium text-ink">{name}</span>
      {showMix && (
        <>
          <button
            type="button"
            aria-label="Mute"
            aria-pressed={muted}
            disabled={readOnly}
            onClick={() => onChange(id, { muted: !muted })}
            className={cx(
              "h-8 w-10 rounded-control text-xs font-bold transition-colors duration-150 disabled:opacity-40",
              muted
                ? "bg-warning text-surface-950"
                : "bg-surface-700 text-ink-muted hover:bg-surface-600",
            )}
          >
            <span aria-hidden>M</span>
          </button>
          <Slider
            className="w-40"
            label="Volume"
            value={volume}
            min={VOLUME_MIN_DB}
            max={VOLUME_MAX_DB}
            step={1}
            format={formatDb}
            disabled={readOnly}
            onChange={(v) => onChange(id, { volume: v })}
          />
        </>
      )}
      {showFx && (
        <div className="flex gap-3">
          <Knob
            label="Filter"
            value={freqToNorm(effects.filterFreq)}
            step={0.01}
            format={(v) => formatHz(normToFreq(v))}
            disabled={readOnly}
            onChange={(v) => onChange(id, { effects: { filterFreq: normToFreq(v) } })}
          />
          <Knob
            label="Reverb"
            value={effects.reverbWet}
            format={formatPercent}
            disabled={readOnly}
            onChange={(v) => onChange(id, { effects: { reverbWet: v } })}
          />
          <Knob
            label="Delay"
            value={effects.delayWet}
            format={formatPercent}
            disabled={readOnly}
            onChange={(v) => onChange(id, { effects: { delayWet: v } })}
          />
        </div>
      )}
    </div>
  );
});

export interface TrackControlsPanelProps {
  tracks: readonly TrackMix[];
  onChange: (trackId: string, patch: TrackPatch) => void;
  colorFor?: (trackId: string) => string | undefined;
  trackName?: (trackId: string) => string;
  readOnly?: boolean;
  parts?: TrackControlsParts;
  className?: string;
}

const defaultTrackName = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** Mixer panel: one strip per track (#16). Presentational: no Tone.js here. */
export function TrackControlsPanel({
  tracks,
  onChange,
  colorFor,
  trackName = defaultTrackName,
  readOnly,
  parts,
  className,
}: TrackControlsPanelProps) {
  return (
    <section aria-label="Track controls" className={cx("flex flex-col gap-2", className)}>
      {tracks.map((track) => (
        <TrackControls
          key={track.id}
          track={track}
          name={trackName(track.id)}
          color={colorFor?.(track.id)}
          onChange={onChange}
          readOnly={readOnly}
          parts={parts}
        />
      ))}
    </section>
  );
}
