export function formatTime(time: number) {
  const seconds = Math.floor(time);
  return (
    Math.floor(seconds / 60) + ":" + (seconds % 60).toString().padStart(2, "0")
  );
}
