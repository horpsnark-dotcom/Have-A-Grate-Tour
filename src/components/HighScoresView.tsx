import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { LocalScore } from '../types/game';

interface HighScoresViewProps {
  tourName: string;
  onChangeTourName: (name: string) => void;
  scores: LocalScore[];
  shareText: string;
  currentScore?: number;
  isEndScreen?: boolean;
}

export const HighScoresView: React.FC<HighScoresViewProps> = ({
  tourName,
  onChangeTourName,
  scores,
  shareText,
  currentScore,
  isEndScreen,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-6">
        <h2 className="font-display text-xl font-bold text-[#F8F4FC]">Share your tour</h2>
        <p className="mt-1 text-sm text-[#C4B5D6]">
          Your tour stats are formatted below—copy and share your run anywhere.
        </p>
        <textarea
          readOnly
          rows={3}
          value={shareText}
          className="mt-3 w-full rounded-xl border border-[#35234A] bg-[#140C1C] p-3 text-sm text-[#F8F4FC] focus:border-[#F59E0B] focus:outline-none"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#35234A] bg-[#261935] px-4 py-2 text-sm font-semibold text-[#F8F4FC] transition-colors hover:border-[#F59E0B] hover:bg-[#322146]"
          >
            {copied ? <Check className="h-4 w-4 text-[#10B981]" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied to clipboard' : 'Copy summary'}
          </button>

          <label className="flex items-center gap-2 text-xs text-[#C4B5D6]">
            <span>Tour name:</span>
            <input
              type="text"
              maxLength={14}
              value={tourName}
              onChange={(e) => onChangeTourName(e.target.value)}
              className="h-9 w-36 rounded-lg border border-[#35234A] bg-[#140C1C] px-2.5 text-sm text-[#F8F4FC] focus:border-[#F59E0B] focus:outline-none"
            />
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-[#F8F4FC]">Tour Hall of Fame</h2>
          {isEndScreen && typeof currentScore === 'number' && (
            <span className="font-mono-num text-sm font-semibold text-[#F59E0B]">
              Final score: {currentScore.toLocaleString()} pts
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-[#C4B5D6]">
          Saved locally in your browser so your best runs persist across sessions on GitHub Pages.
        </p>

        {!scores.length ? (
          <p className="mt-4 text-sm text-[#7C6899]">
            No completed tours recorded yet. Finish a run to post your first score.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[#35234A]">
            {scores.map((entry, idx) => (
              <div key={entry.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="flex items-center gap-3">
                  <span className="font-mono-num w-6 text-xs text-[#C4B5D6]">{idx + 1}.</span>
                  <span className="font-medium text-[#F8F4FC]">{entry.name || 'Head'}</span>
                </div>
                <div className="font-mono-num flex items-center gap-3 text-xs text-[#C4B5D6]">
                  <span>{entry.years} yrs</span>
                  <span>·</span>
                  <span>{entry.shows} shows</span>
                  <span>·</span>
                  <span>{entry.songs} songs</span>
                  <span>·</span>
                  <span className="font-semibold text-[#10B981]">{entry.score.toLocaleString()} pts</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      {isEndScreen && (
        <p className="text-center text-[11px] text-[#7C6899]/70">Made by Justin Bigham</p>
      )}
    </div>
  );
};
