export type MediaInput = { kind: "camera" } | { kind: "video"; file: File };

export class MediaSource {
  private stream: MediaStream | null = null;
  private url: string | null = null;
  private generation = 0;

  constructor(private readonly video: HTMLVideoElement) {}

  async open(input: MediaInput, onEnded: () => void) {
    this.close();
    const generation = this.generation;
    if (input.kind === "video") {
      if (!input.file.size) throw new Error("This video file is empty.");
      this.url = URL.createObjectURL(input.file);
      this.video.src = this.url;
      this.video.load();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        "Camera access requires localhost or a secure HTTPS page.",
      );
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: "user",
      },
      audio: false,
    });
    if (generation !== this.generation) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    this.stream = stream;
    stream.getVideoTracks().forEach((track) =>
      track.addEventListener(
        "ended",
        () => {
          if (generation === this.generation) onEnded();
        },
        { once: true },
      ),
    );
    this.video.srcObject = stream;
  }

  get cameraStream() {
    return this.stream;
  }

  close() {
    this.generation++;
    this.video.pause();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.video.removeAttribute("src");
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.video.load();
  }
}

export function mediaError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError")
      return "Camera permission denied. Allow access or open a local video.";
    if (error.name === "NotFoundError")
      return "No camera found. Connect one or open a local video.";
    if (error.name === "NotReadableError")
      return "Camera is busy or unavailable. Close other camera apps and retry.";
  }
  return error instanceof Error
    ? error.message
    : "The selected source could not be opened.";
}
