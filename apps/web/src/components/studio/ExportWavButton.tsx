import { useState } from "react";
import { downloadBlob } from "../../modes/chaos/exportBeat";
import { Button, type ButtonSize, type ButtonVariant } from "../ui/Button";
import { useToast } from "../ui/Toast";

export interface ExportWavButtonProps {
  /** The download's name, e.g. "beatroom-k7x2mq.wav". */
  fileName: string;
  /**
   * Renders the WAV: the parent passes the engine's `exportWav` with the grid it shows, so
   * this button never touches the audio module (guide §6).
   */
  render: () => Promise<Blob>;
  size?: ButtonSize;
  variant?: ButtonVariant;
  className?: string;
}

/**
 * "Export WAV" (#60, plan §2.1, §2.5): renders the beat in the browser and downloads it.
 * Disabled while its own render runs; a failure shows its message as a toast.
 */
export function ExportWavButton({
  fileName,
  render,
  size,
  variant = "secondary",
  className,
}: ExportWavButtonProps) {
  const [rendering, setRendering] = useState(false);
  const toast = useToast();

  const onClick = async () => {
    setRendering(true);
    try {
      downloadBlob(fileName, await render());
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : null;
      toast.show(message ?? "Couldn't export the WAV.", "error");
    } finally {
      setRendering(false);
    }
  };

  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      disabled={rendering}
      aria-busy={rendering}
      onClick={() => void onClick()}
    >
      {rendering ? "Rendering…" : "Export WAV"}
    </Button>
  );
}
