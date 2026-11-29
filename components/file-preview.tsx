type F = { id: string; path: string; mime: string; text: string | null; size: number };

export function FilePreview({ file, compact = false }: { file: F; compact?: boolean }) {
  const url = `/api/files/${file.id}`;
  if (file.mime.startsWith("image/") && file.mime !== "image/svg+xml") {
    return <img src={url} alt={file.path} style={{ imageRendering: "pixelated" }} className={`min-w-[6rem] rounded-lg border border-zinc-800 bg-zinc-950 object-contain ${compact ? "max-h-48" : "max-h-[32rem]"}`} />;
  }
  if (file.mime.startsWith("audio/")) return <audio controls src={url} className="w-full" />;
  if (file.mime.startsWith("video/")) return <video controls src={url} className="max-h-96 w-full rounded-lg" />;
  if (file.text !== null) {
    return (
      <pre className={`overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-200 ${compact ? "max-h-48" : "max-h-[32rem]"}`}>
        {file.text}
      </pre>
    );
  }
  return (
    <a href={`${url}?download`} className="btn-secondary">Download {file.path.split("/").pop()} ({Math.round(file.size / 1024)} KB)</a>
  );
}
