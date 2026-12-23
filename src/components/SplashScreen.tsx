"use client";
import { useEffect, useState } from "react";
import { SOLIT_LOGO } from "@/lib/logo";

/**
 * Loading screen branded yang muncul pas app dibuka (cold start / reload),
 * lalu fade-out otomatis. Full web → auto-update, gak perlu rebuild APK.
 * Di-mount di root layout. Gak muncul lagi pas pindah halaman (SPA nav).
 */
export default function SplashScreen() {
  const [hide, setHide] = useState(false); // mulai fade
  const [gone, setGone] = useState(false); // unmount total

  useEffect(() => {
    const t1 = setTimeout(() => setHide(true), 1800); // tampil penuh ~1.8s
    const t2 = setTimeout(() => setGone(true), 2280); // unmount setelah fade
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (gone) return null;

  return (
    <div className={`scs-root${hide ? " scs-hide" : ""}`} aria-hidden="true">
      <style>{`
        .scs-root{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;
          align-items:center;justify-content:center;opacity:1;transition:opacity .46s ease;
          background:
            radial-gradient(760px 440px at 50% 36%,rgba(34,211,238,.30),transparent 60%),
            radial-gradient(620px 420px at 50% 118%,rgba(14,116,144,.55),transparent 70%),
            linear-gradient(180deg,#0a1017 0%,#0b2630 100%);}
        .scs-hide{opacity:0;pointer-events:none}
        .scs-ring{position:absolute;top:calc(50% - 86px);left:50%;width:132px;height:132px;border-radius:50%;
          border:1.5px solid rgba(34,211,238,.5);transform:translate(-50%,-50%) scale(.6);opacity:0;
          animation:scs-ring 2.6s ease-out infinite}
        .scs-ring.d2{animation-delay:.9s}
        .scs-ring.d3{animation-delay:1.8s}
        @keyframes scs-ring{0%{transform:translate(-50%,-50%) scale(.55);opacity:.8}
          70%{opacity:0}100%{transform:translate(-50%,-50%) scale(1.9);opacity:0}}
        .scs-logo{width:116px;height:116px;object-fit:contain;
          filter:drop-shadow(0 16px 30px rgba(6,182,212,.5));
          opacity:0;transform:scale(.82) translateY(6px);
          animation:scs-pop .9s cubic-bezier(.2,.9,.3,1.2) .1s forwards}
        @keyframes scs-pop{to{opacity:1;transform:scale(1) translateY(0)}}
        .scs-word{margin-top:26px;font-size:30px;font-weight:800;letter-spacing:-.02em;color:#fff;
          font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
          opacity:0;transform:translateY(10px);animation:scs-up .7s ease .5s forwards}
        .scs-word b{color:#2dd4ef;font-weight:800}
        .scs-tag{margin-top:8px;font-size:12.5px;color:#9fd6e3;letter-spacing:.01em;
          opacity:0;transform:translateY(10px);animation:scs-up .7s ease .72s forwards}
        @keyframes scs-up{to{opacity:1;transform:translateY(0)}}
        .scs-dots{position:absolute;bottom:72px;display:flex;gap:7px;opacity:0;
          animation:scs-fade .5s ease 1.05s forwards}
        .scs-dots span{width:7px;height:7px;border-radius:50%;background:#2dd4ef;
          animation:scs-bounce 1.1s ease infinite}
        .scs-dots span:nth-child(2){animation-delay:.15s}
        .scs-dots span:nth-child(3){animation-delay:.3s}
        @keyframes scs-bounce{0%,100%{transform:translateY(0);opacity:.5}
          50%{transform:translateY(-6px);opacity:1}}
        @keyframes scs-fade{to{opacity:1}}
        @media (prefers-reduced-motion:reduce){.scs-root *{animation:none!important}
          .scs-logo,.scs-word,.scs-tag,.scs-dots{opacity:1!important;transform:none!important}}
      `}</style>
      <span className="scs-ring" />
      <span className="scs-ring d2" />
      <span className="scs-ring d3" />
      <img className="scs-logo" src={SOLIT_LOGO} alt="Solit Chat" />
      <div className="scs-word">
        Solit <b>Chat</b>
      </div>
      <div className="scs-tag">Chat internal tim Solit 03</div>
      <div className="scs-dots">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}