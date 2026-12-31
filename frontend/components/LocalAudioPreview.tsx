"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines } from "lucide-react";

const BAR_COUNT = 96;

function peakBars(buffer: AudioBuffer) {
  const peaks = Array<number>(BAR_COUNT).fill(0);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    const stride = Math.max(1, Math.floor(samples.length / (BAR_COUNT * 2048)));
    for (let index = 0; index < samples.length; index += stride) {
      const bin = Math.floor(index * BAR_COUNT / samples.length);
      peaks[bin] = Math.max(peaks[bin], Math.abs(samples[index]));
    }
  }
  return peaks;
}

export function LocalAudioPreview({ seek, start, end }: {
  seek?: { seconds: number };
  start?: number | null;
  end?: number | null;
}) {
  const [file, setFile] = useState<File>();
  const [track, setTrack] = useState<{ url: string; peaks: number[]; duration: number }>();
  const [error, setError] = useState("");
  const [position, setPosition] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (!file) return;
    let active = true;
    let objectUrl: string | undefined;
    async function decode(source: File) {
      try {
        const context = new AudioContext();
        try {
          const decoded = await context.decodeAudioData(await source.arrayBuffer());
          if (!active) return;
          if (!decoded.duration) throw new Error("Empty audio");
          const peaks = peakBars(decoded);
          objectUrl = URL.createObjectURL(source);
          setTrack({ url: objectUrl, peaks, duration: decoded.duration });
        } finally {
          await context.close();
        }
      } catch {
        if (active) setError("This audio file could not be decoded. Try a supported audio format.");
      }
    }
    void decode(file);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  useEffect(() => {
    if (!seek || !track || !audio.current) return;
    audio.current.currentTime = Math.min(seek.seconds, track.duration);
  }, [seek, track]);

  return (
    <div className="editor-media">
      <label className="editor-control audio-picker">
        <AudioLines size={15} />{file ? "Replace local audio" : "Attach local audio"}
        <input type="file" accept="audio/*" aria-label="Attach local audio" className="sr-only"
          onChange={(event) => {
            const next = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!next) return;
            setTrack(undefined);
            setPosition(0);
            setError("");
            setFile(next);
          }} />
      </label>
      {file && <button type="button" className="editor-text-action" onClick={() => {
        setFile(undefined);
        setTrack(undefined);
        setError("");
        setPosition(0);
      }}>Remove audio</button>}
      {error && <p role="alert">{error}</p>}
      {file && !track && !error && <p role="status">Reading local audio…</p>}
      {track && (
        <div className="audio-track">
          <div className="audio-wave" role="img" aria-label="Waveform of the attached audio">
            {track.peaks.map((peak, index) => {
              const from = index * track.duration / BAR_COUNT;
              const to = (index + 1) * track.duration / BAR_COUNT;
              const selected = start != null && end != null && from < end && to > start;
              return <i key={index} data-selected={selected} style={{ height: Math.max(1, peak * 40) }} />;
            })}
            <span className="audio-playhead" style={{ left: (position / track.duration) * 100 + "%" }} />
          </div>
          <audio ref={audio} controls src={track.url} aria-label="Local audio playback"
            onError={() => setError("The selected file could not be played in this browser.")}
            onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)} />
          <span className="audio-file-name">{file?.name} · Local preview</span>
        </div>
      )}
    </div>
  );
}

