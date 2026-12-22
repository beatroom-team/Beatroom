# Samples

One sample per track, served at `/samples/<id>.wav` (see `TRACK_IDS` in `packages/shared/src/constants.ts` and `createEmptyTrack` in `packages/shared/src/model.ts`). Rules: [implementation guide §7](../../../../docs/implementation-guide.md#7-audio-rules).

**Format (drum & sample tracks):** RIFF WAV, PCM 16-bit, mono, 44.1 kHz. Every file starts cleanly on its attack (leading silence trimmed; 1–2 ms fade-in removes clicks), is mastered for balanced loudness across the kit, and ends with a short fade-out.

**Total WAV size:** 209,502 bytes (about 205 KB).

| File | Description | Length | Source | License |
|---|---|---|---|---|
| `kick.wav` | Punchy kick drum (`Kit8/kick` + 60 Hz body) | 0.36 s | [Tonejs/audio](https://github.com/Tonejs/audio) (`cwilso/web-audio-samples`) | Apache 2.0 / MIT |
| `snare.wav` | Layered hip-hop snare (`LINN/snare` + `Kit3/snare`) | 0.26 s | [Tonejs/audio](https://github.com/Tonejs/audio) (`cwilso/web-audio-samples`) | Apache 2.0 / MIT |
| `hat.wav` | Tight closed hi-hat (`Kit8/hihat`, balanced below snare) | 0.14 s | [Tonejs/audio](https://github.com/Tonejs/audio) (`cwilso/web-audio-samples`) | Apache 2.0 / MIT |
| `clap.wav` | 808-style clap (tightened & compressed) | 0.26 s | [Sorinious_Genious on Freesound](https://freesound.org/people/Sorinious_Genious/sounds/561113/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `bass.wav` | Bass note, root **C2** (tamed level & 400 Hz low-pass) | 0.55 s | [SpankMyFilth on Freesound](https://freesound.org/people/SpankMyFilth/sounds/214846/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `synth.wav` | Grand piano note, root **C4** (Salamander `C4`) | 0.80 s | [Salamander Grand Piano](https://github.com/Tonejs/audio/tree/master/salamander) by Alexander Holm | [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/) |

### Multi-Sample Piano (`piano/`)

`AudioEngine` powers the `keys` piano roll with a `Tone.Sampler` loaded from 9 Salamander Grand Piano (Yamaha C5) MP3 notes (`C3`, `Ds3`, `Fs3`, `A3`, `C4`, `Ds4`, `Fs4`, `A4`, `C5`; 2.0 s each, leading silence trimmed, presence EQ'd, ~291 KB total) so every pitch in `C3–B4` shifts by at most one semitone.

Each WAV file was converted with ffmpeg: downmixed to mono, resampled to 44.1 kHz, trimmed to start on the attack, mastered for kit balance, faded out, and written as 16-bit PCM. The bass and synth keep their root notes (C2 and C4).

To replace a sample, keep the file name, the format and the root note, update this table, and run `pnpm test` (`apps/web/src/audio/samples.test.ts` checks the format and the total size).
