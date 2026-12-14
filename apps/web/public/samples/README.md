# Samples

One sample per track, served at `/samples/<id>.wav` (see `TRACK_IDS` in `packages/shared/src/constants.ts` and `createEmptyTrack` in `packages/shared/src/model.ts`). Rules: [implementation guide §7](../../../../docs/implementation-guide.md#7-audio-rules).

**Format:** RIFF WAV, PCM 16-bit, mono, 44.1 kHz. Every file starts on its attack (no leading silence; a 0.5 ms fade-in removes the click at the cut point), is peak-normalized to -1 dBFS and ends with a short fade-out.

**Total size:** 269,274 bytes (about 263 KB).

| File | Description | Length | Source | License |
|---|---|---|---|---|
| `kick.wav` | Kick drum | 0.50 s | [Sorinious_Genious on Freesound](https://freesound.org/people/Sorinious_Genious/sounds/561280/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `snare.wav` | Lo-fi snare | 0.40 s | [deadrobotmusic on Freesound](https://freesound.org/people/deadrobotmusic/sounds/737300/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `hat.wav` | Closed hi-hat | 0.15 s | [M0nsterHD on Freesound](https://freesound.org/people/M0nsterHD/sounds/811628/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `clap.wav` | 808-style clap | 0.40 s | [Sorinious_Genious on Freesound](https://freesound.org/people/Sorinious_Genious/sounds/561113/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `bass.wav` | Bass note, root **C2** | 0.80 s | [SpankMyFilth on Freesound](https://freesound.org/people/SpankMyFilth/sounds/214846/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `synth.wav` | Piano note used for the synth track, root **C4** | 0.80 s | [Sadiquecat on Freesound](https://freesound.org/people/Sadiquecat/sounds/794435/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

Each file was converted from the original with ffmpeg: downmixed to mono, resampled to 44.1 kHz, trimmed to start on the attack and cut to the length above, faded out, peak-normalized and written as 16-bit PCM. The synth source is a long piano note, cut to 0.8 s with a 150 ms fade-out. The bass and synth keep their root notes (C2 and C4) so a sampler can pitch them.

To replace a sample, keep the file name, the format and the root note, update this table, and run `pnpm test` (`apps/web/src/audio/samples.test.ts` checks the format and the total size).
