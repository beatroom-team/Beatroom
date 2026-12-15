import { FinishWorkSchema, RECORD_NAME_MAX } from "@beatroom/shared";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";

export interface FinishWorkDialogProps {
  open: boolean;
  /** The name the field starts with, e.g. "Open Floor Session · 16 Dec 2026". */
  suggestion: string;
  /** Called with the cleaned-up name; the store sends finish-work (plan §2.6). */
  onFinish: (name: string) => void;
  onClose: () => void;
}

/**
 * Finish work (#140, plan §2.6): name the record and lock the room. The name is checked
 * with the same schema the server uses, so a refusal is explained before it is sent.
 */
export function FinishWorkDialog({ open, suggestion, onFinish, onClose }: FinishWorkDialogProps) {
  const [name, setName] = useState(suggestion);
  const [error, setError] = useState<string | undefined>();

  // Start fresh each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setName(suggestion);
    setError(undefined);
  }, [open, suggestion]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = FinishWorkSchema.safeParse({ name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the name");
      return;
    }
    onFinish(parsed.data.name);
  }

  return (
    <Modal open={open} onClose={onClose} title="Finish work">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <p className="text-sm text-ink-muted">
          Name the record. Finishing locks the grid and keys for everyone, and the beat loops on the
          outcome screen.
        </p>
        <Input
          label="Record name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(undefined);
          }}
          hint={`Up to ${RECORD_NAME_MAX} characters`}
          error={error}
          autoFocus
          autoComplete="off"
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Keep jamming
          </Button>
          <Button type="submit">Finish work</Button>
        </div>
      </form>
    </Modal>
  );
}
