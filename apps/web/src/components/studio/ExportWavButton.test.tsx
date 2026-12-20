import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../ui/Toast";
import { ExportWavButton } from "./ExportWavButton";

const download = vi.hoisted(() => vi.fn<(fileName: string, blob: Blob) => void>());
vi.mock("../../modes/chaos/exportBeat", () => ({ downloadBlob: download }));

function setup(renderWav: () => Promise<Blob>) {
  render(
    <ToastProvider>
      <ExportWavButton fileName="beatroom-k7x2mq.wav" render={renderWav} />
    </ToastProvider>,
  );
  return screen.getByRole("button");
}

/** A render the test finishes by hand. */
function deferred() {
  let resolve: (blob: Blob) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<Blob>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => download.mockClear());

describe("ExportWavButton", () => {
  it("says Export WAV while idle", () => {
    const button = setup(() => Promise.resolve(new Blob()));
    expect(button).toHaveTextContent("Export WAV");
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("aria-busy", "false");
  });

  it("is disabled and busy while rendering, then downloads the file", async () => {
    const pending = deferred();
    const renderWav = vi.fn(() => pending.promise);
    const button = setup(renderWav);
    fireEvent.click(button);
    expect(button).toHaveTextContent("Rendering…");
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button);
    expect(renderWav).toHaveBeenCalledOnce();

    const blob = new Blob(["RIFF"], { type: "audio/wav" });
    await act(() => {
      pending.resolve(blob);
      return pending.promise;
    });
    expect(download).toHaveBeenCalledWith("beatroom-k7x2mq.wav", blob);
    expect(button).toHaveTextContent("Export WAV");
    expect(button).toBeEnabled();
  });

  it("shows the error as a toast and can be clicked again", async () => {
    const pending = deferred();
    const button = setup(() => pending.promise);
    fireEvent.click(button);
    await act(() => {
      pending.reject(new Error("The sounds are still loading."));
      return pending.promise.catch(() => {});
    });
    expect(screen.getByText("The sounds are still loading.")).toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
    expect(button).toBeEnabled();
  });

  it("falls back to a generic message", async () => {
    const button = setup(() => Promise.reject(new Error("")));
    fireEvent.click(button);
    expect(await screen.findByText("Couldn't export the WAV.")).toBeInTheDocument();
  });
});
