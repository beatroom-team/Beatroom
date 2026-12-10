import { lazy, Suspense } from "react";
import { roomLink } from "../../net/roomCode";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { useToast } from "../ui/Toast";

// The QR library only loads when someone opens the dialog.
const QRCodeSVG = lazy(() => import("qrcode.react").then((m) => ({ default: m.QRCodeSVG })));

export interface ShareDialogProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
  /** Injected for tests; defaults to this page's origin. */
  origin?: string;
}

/** Share a room by link or QR code, so spectators can join from their phones (plan §2). */
export function ShareDialog({
  open,
  onClose,
  roomCode,
  origin = window.location.origin,
}: ShareDialogProps) {
  const toast = useToast();
  const link = roomLink(roomCode, origin);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.show("Link copied", "success");
    } catch {
      toast.show("Couldn't copy. Select the link and copy it yourself.", "error");
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Invite people">
      <div className="flex flex-col gap-5">
        <div className="flex items-end gap-2">
          <Input
            className="flex-1"
            label="Room link"
            readOnly
            value={link}
            onFocus={(event) => event.currentTarget.select()}
          />
          <Button variant="secondary" onClick={() => void copy()}>
            Copy
          </Button>
        </div>
        <div className="flex flex-col items-center gap-2">
          <div className="rounded-control bg-white p-3">
            <Suspense fallback={<div className="size-44" aria-hidden />}>
              <QRCodeSVG value={link} size={176} title={`QR code for room ${roomCode}`} />
            </Suspense>
          </div>
          <p className="text-xs text-ink-subtle">Scan to join from a phone.</p>
        </div>
        <Button variant="ghost" className="self-end" onClick={onClose}>
          Done
        </Button>
      </div>
    </Modal>
  );
}
