import { useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle, Music2, Shuffle } from 'lucide-react';
import { fetchRandomArchiveShow, type ArchiveTrack } from '../utils/archiveMusic';

type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export function ArchiveMusicPlayer() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const nextTracksRef = useRef<ArchiveTrack[]>([]);
  const requestRef = useRef<AbortController | null>(null);
  const autoPlayRef = useRef(false);
  const [track, setTrack] = useState<ArchiveTrack | null>(null);
  const [status, setStatus] = useState<PlayerStatus>('idle');
  const [error, setError] = useState('');

  const selectTrack = useCallback((nextTrack: ArchiveTrack) => {
    autoPlayRef.current = true;
    setTrack(nextTrack);
    setStatus('loading');
    setError('');
  }, []);

  const startRandomShow = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    audioRef.current?.pause();
    nextTracksRef.current = [];
    autoPlayRef.current = true;
    setStatus('loading');
    setError('');

    try {
      const show = await fetchRandomArchiveShow(controller.signal);
      if (controller.signal.aborted) return;

      const firstTrackIndex = Math.floor(Math.random() * show.tracks.length);
      nextTracksRef.current = show.tracks.slice(firstTrackIndex + 1);
      selectTrack(show.tracks[firstTrackIndex]);
    } catch (reason) {
      if (controller.signal.aborted) return;
      autoPlayRef.current = false;
      setStatus('error');
      setError(reason instanceof Error ? reason.message : 'Could not load a show from Archive.org.');
    }
  }, [selectTrack]);

  const playNextTrack = useCallback(() => {
    const nextTrack = nextTracksRef.current.shift();
    if (nextTrack) {
      selectTrack(nextTrack);
      return;
    }
    void startRandomShow();
  }, [selectTrack, startRandomShow]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!track || !audio || !autoPlayRef.current) return;

    audio.load();
    void audio.play().then(
      () => {
        autoPlayRef.current = false;
        setStatus('playing');
      },
      (reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return;
        autoPlayRef.current = false;
        setStatus('paused');
        setError('Playback did not start. Press Play in the audio controls to begin.');
      },
    );
  }, [track]);

  useEffect(
    () => () => {
      requestRef.current?.abort();
      audioRef.current?.pause();
    },
    [],
  );

  const statusLabel: Record<PlayerStatus, string> = {
    idle: 'Ready to tune in',
    loading: 'Finding a live show…',
    playing: 'Now playing',
    paused: 'Paused',
    error: 'Could not start playback',
  };

  return (
    <section
      className="mb-6 flex flex-col gap-4 rounded-2xl border border-[#35234A] bg-[#1C1226] p-4 sm:flex-row sm:items-center sm:justify-between"
      aria-label="Grateful Dead live music player"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#F8F4FC]">
          <Music2 className="h-4 w-4 shrink-0 text-[#F59E0B]" />
          <span>Live show radio</span>
          <span className="text-xs font-normal text-[#C4B5D6]" aria-live="polite">
            {statusLabel[status]}
          </span>
        </div>
        {track ? (
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-xs">
            <span className="font-medium text-[#F8F4FC]">{track.title}</span>
            <span className="text-[#C4B5D6]">
              {track.showTitle} · {track.showDate}
            </span>
            <a
              href={`https://archive.org/details/${encodeURIComponent(track.identifier)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#F59E0B] underline-offset-2 hover:underline"
            >
              Archive.org recording
            </a>
          </div>
        ) : (
          <p className="mt-1 text-xs text-[#C4B5D6]">
            Random Grateful Dead concert tracks streamed from the Internet Archive.
          </p>
        )}
        {error && (
          <p className="mt-2 text-xs text-[#FDA4AF]" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:items-end">
        <button
          type="button"
          onClick={() => void startRandomShow()}
          disabled={status === 'loading'}
          className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#5A3A73] bg-[#261935] px-3 text-xs font-medium text-[#F8F4FC] transition-colors hover:bg-[#322146] disabled:cursor-wait disabled:opacity-60"
        >
          {status === 'loading' ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Shuffle className="h-4 w-4" />
          )}
          {track ? 'New random show' : 'Play random show'}
        </button>
        {track && (
          <audio
            ref={audioRef}
            className="h-10 w-full sm:w-72"
            src={track.url}
            controls
            preload="none"
            aria-label="Grateful Dead live show audio"
            onPlay={() => {
              autoPlayRef.current = false;
              setStatus('playing');
              setError('');
            }}
            onPause={() => setStatus((current) => (current === 'loading' ? current : 'paused'))}
            onEnded={playNextTrack}
            onError={() => {
              setStatus('error');
              setError('This Archive.org track could not be played. Try a new random show.');
            }}
          />
        )}
      </div>
    </section>
  );
}
