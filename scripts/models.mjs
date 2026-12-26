import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";

const directory = new URL("../public/models/", import.meta.url);
await mkdir(directory, { recursive: true });

const checksums = {
  lite: "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a",
  full: "5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1",
  heavy: "64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b",
};

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

await Promise.all(
  Object.entries(checksums).map(async ([model, checksum]) => {
    const name = "pose_landmarker_" + model;
    const target = new URL(name + ".task", directory);
    const existing = await readFile(target).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (existing && hash(existing) === checksum) return;
    const source =
      "https://storage.googleapis.com/mediapipe-models/pose_landmarker/" +
      name +
      "/float16/1/" +
      name +
      ".task";
    const response = await fetch(source, {
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok)
      throw new Error(
        "Download failed for " + model + " (" + response.status + ")",
      );
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (hash(bytes) !== checksum)
      throw new Error("Model checksum mismatch for " + model);
    const temporary = new URL(name + "." + process.pid + ".tmp", directory);
    try {
      await writeFile(temporary, bytes);
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
    console.log("Prepared " + name + ".task");
  }),
);
