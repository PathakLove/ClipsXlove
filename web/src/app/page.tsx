import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/env";

const FEATURES = [
  {
    title: "Finds the moments that hold attention",
    body: "Transcribes your audio locally, then ranks the strongest 15 to 60 second segments with a title and score.",
  },
  {
    title: "Vertical 9:16, ready to post",
    body: "Each clip is cut with FFmpeg, cropped to 1080×1920, and gets word-group captions burned in.",
  },
  {
    title: "Your files, your rules",
    body: "Upload only videos you own or have permission to use. We do not download from platforms that forbid it.",
  },
];

const STEPS = [
  { n: "01", title: "Upload", body: "Drop in a long video up to 2 GB in MP4, MOV, MKV, WebM or AVI." },
  { n: "02", title: "Analyse", body: "Speech is transcribed and the best moments are picked and scored." },
  { n: "03", title: "Export", body: "Download vertical clips with captions, ready for Shorts, Reels or TikTok." },
];

const FAQ = [
  {
    q: "Is it free?",
    a: "Transcription runs on the processing server with an open-source model, and clip picking uses a free-tier AI key. Free tiers have rate limits, so very heavy use may need a paid plan later.",
  },
  {
    q: "Can I import YouTube links?",
    a: "Not yet. URL import is validated but disabled. Upload the file you have the rights to use instead.",
  },
  {
    q: "How long does processing take?",
    a: "It depends on video length and server speed. Transcription is CPU-heavy, so an hour-long video can take a while.",
  },
];

export default function LandingPage() {
  const ready = isSupabaseConfigured();
  return (
    <div className="relative overflow-hidden">
      <div aria-hidden className="glow-orb -top-40 left-1/2 h-[28rem] w-[28rem] -translate-x-1/2 bg-violet-600/30" />
      <div aria-hidden className="glow-orb top-96 -right-24 h-80 w-80 bg-blue-600/20" />

      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <span className="text-lg font-semibold tracking-tight gradient-text">ClipsXlove AI</span>
        <Link href="/login" className="rounded-lg px-4 py-2 text-sm text-slate-300 transition hover:bg-white/5 hover:text-white">
          Sign in
        </Link>
      </header>

      <section className="mx-auto max-w-4xl px-5 pb-20 pt-14 text-center md:pt-24">
        <p className="mx-auto inline-flex rounded-full border border-violet-400/30 bg-violet-500/10 px-3 py-1 text-xs text-violet-200">
          AI clipping for creators
        </p>
        <h1 className="mt-6 text-4xl font-semibold leading-tight tracking-tight md:text-6xl">
          Turn Long Videos Into <span className="gradient-text">Viral Shorts.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-base text-slate-400 md:text-lg">
          Upload a long video. ClipsXlove transcribes it, finds the strongest moments and gives you vertical clips with captions.
        </p>
        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href={ready ? "/login?mode=signup" : "/login?error=config"} className="btn-primary w-full sm:w-auto">
            Start clipping free
          </Link>
          <a href="#how" className="btn-secondary w-full sm:w-auto">
            See how it works
          </a>
        </div>
      </section>

      <section aria-label="Features" className="mx-auto grid max-w-6xl gap-4 px-5 md:grid-cols-3">
        {FEATURES.map((f) => (
          <div key={f.title} className="glass rounded-2xl p-6">
            <h2 className="text-lg font-medium">{f.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">{f.body}</p>
          </div>
        ))}
      </section>

      <section id="how" aria-label="How it works" className="mx-auto max-w-5xl px-5 py-24">
        <h2 className="text-center text-3xl font-semibold tracking-tight">How it works</h2>
        <ol className="mt-12 grid gap-6 md:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.n} className="glass rounded-2xl p-6">
              <span className="gradient-text text-sm font-semibold">{s.n}</span>
              <h3 className="mt-3 text-xl font-medium">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Pricing" className="mx-auto max-w-3xl px-5 pb-24 text-center">
        <h2 className="text-3xl font-semibold tracking-tight">Simple to start</h2>
        <p className="mt-4 text-slate-400">
          The core workflow is free to try. Paid plans for higher limits are not available yet.
        </p>
      </section>

      <section aria-label="FAQ" className="mx-auto max-w-3xl px-5 pb-24">
        <h2 className="text-center text-3xl font-semibold tracking-tight">Questions</h2>
        <div className="mt-10 space-y-3">
          {FAQ.map((item) => (
            <details key={item.q} className="glass group rounded-2xl p-5">
              <summary className="cursor-pointer list-none font-medium">{item.q}</summary>
              <p className="mt-3 text-sm leading-relaxed text-slate-400">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-label="Sign up" className="mx-auto max-w-3xl px-5 pb-24">
        <div className="glass rounded-3xl p-10 text-center">
          <h2 className="text-2xl font-semibold tracking-tight">Make your next clip today</h2>
          <Link href="/login?mode=signup" className="btn-primary mt-6">
            Create your account
          </Link>
        </div>
      </section>

      <footer className="border-t border-white/10 px-5 py-8 text-center text-xs text-slate-500">
        ClipsXlove AI · Only upload content you own or have permission to use.
      </footer>
    </div>
  );
}
