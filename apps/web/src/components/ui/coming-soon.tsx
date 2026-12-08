'use client';

import type { LucideIcon } from 'lucide-react';
import { Sparkles, Mail } from 'lucide-react';

/**
 * A polished "coming soon" placeholder for modules that are scaffolded but
 * not part of the MVP pilot. Replaces mock content so the page still feels
 * intentional and lets us collect interest via the feedback CTA.
 */
export function ComingSoon({
  title,
  description,
  icon: Icon = Sparkles,
  eta,
  capabilities = [],
  contactEmail = 'product@secureline.in',
}: {
  title: string;
  description: string;
  icon?: LucideIcon;
  eta?: string;
  capabilities?: string[];
  contactEmail?: string;
}) {
  const subject = encodeURIComponent(`Beta access: ${title}`);
  const body = encodeURIComponent(
    `Hi Secureline team,\n\nI'd like early access to "${title}" when it's ready.\n\nUse case:\n\n— Sent from the Secureline GRC platform`,
  );

  return (
    <div className="page-section max-w-[960px]">
      <div className="card p-10">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-6">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 flex items-center justify-center flex-shrink-0">
            <Icon className="w-7 h-7 text-indigo-600" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="heading-1">{title}</h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                Coming soon
              </span>
              {eta ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-500">
                  ETA · {eta}
                </span>
              ) : null}
            </div>
            <p className="text-[14px] text-slate-500 mt-2 leading-relaxed max-w-[680px]">
              {description}
            </p>
          </div>
        </div>

        {capabilities.length > 0 ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {capabilities.map((cap) => (
              <div
                key={cap}
                className="flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50/50 px-4 py-3"
              >
                <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 mt-[7px] flex-shrink-0" />
                <p className="text-[13px] text-slate-700 leading-snug">{cap}</p>
              </div>
            ))}
          </div>
        ) : null}

        <div className="mt-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-6 border-t border-slate-100">
          <p className="text-xs text-slate-500">
            Want to help shape this module? We&apos;re taking design-partner slots now.
          </p>
          <a
            href={`mailto:${contactEmail}?subject=${subject}&body=${body}`}
            className="btn btn-primary gap-2 text-[13px] w-full sm:w-auto justify-center"
          >
            <Mail className="w-4 h-4" />
            Request beta access
          </a>
        </div>
      </div>
    </div>
  );
}
